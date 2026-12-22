import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { workoutIdOf } from '@/domain/contexts/planning'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { leaseFreed, runCron, waitForRows } from '@/tests/jobs'
import { objectiveLines } from '@/tests/logs'
import { countedBy } from '@/tests/objectives'
import { AVAILABILITY } from '@/tests/season-plans'
import { watching } from '@/tests/watch'

const NIGHTLY = '30 3 * * *'
const USER = 'user_on_the_watch'
const DAY_MS = 24 * 60 * 60 * 1000

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let watch: ReturnType<typeof watching>
let athleteId: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  watch = watching(environment, clerk, ownerUrl)
  // A week back, so no Activity falls in the plan's first week and fills it, whatever day the test runs.
  await athletes.fake('/_fake/history', { count: 3, daysBack: 7 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
})

const deliveriesAre = (
  done: (rows: { status: string }[]) => boolean,
  athlete = athleteId
) =>
  waitForRows(
    ownerUrl,
    `select key, status, failure, event_id from providers.deliveries
     where athlete_id = '${athlete}' order by key`,
    (rows) => done(rows as { status: string }[])
  )

describe("an approved Season Plan on the Athlete's watch", () => {
  it('reaches the calendar exactly once, even when the answer is lost and it is sent again, and its status says so', async () => {
    // Intervals.icu keeps the events, but TrainWise never hears back, as after a timeout.
    await athletes.fake('/_fake/events/fail', {
      status: 503,
      times: 1,
      applied: true,
    })

    const versionId = await watch.approvePlan(USER, AVAILABILITY)
    const planned = await watch.plannedFor(versionId)
    const failed = await deliveriesAre(
      (rows) =>
        rows.length === planned.length &&
        rows.every(({ status }) => status === 'failed')
    )
    const afterFailure = await watch.workoutsOn(athleteId)
    // The nightly run asks again, as the queue's own retry would later.
    await runCron(environment, NIGHTLY)
    const sent = await deliveriesAre(
      (rows) =>
        rows.length === planned.length &&
        rows.every(({ status }) => status === 'sent')
    )

    expect(planned.length).toBeGreaterThan(0)
    expect(failed.map(({ failure }) => failure)).toEqual(
      planned.map(() => 'unreachable')
    )
    expect(afterFailure).toEqual(planned)
    expect(await watch.workoutsOn(athleteId)).toEqual(planned)
    expect(
      sent.map(({ event_id }) => Number(event_id)).toSorted((a, b) => a - b)
    ).toEqual(
      (await watch.eventsOf(athleteId))
        .map(({ id }) => id)
        .toSorted((a, b) => a - b)
    )
    // Each Workout's Delivery ended twice: failed, then sent, in time unless its day had begun in the furthest east.
    const lines = await objectiveLines(
      'jobs',
      'workout delivery ended',
      (line) => line.athleteId === athleteId,
      2 * sent.length
    )
    const ended = lines.map(({ workoutId, outcome, reason, inTime }) => ({
      workoutId,
      outcome,
      reason,
      inTime,
    }))
    const begun = new Date(Date.now() + (DAY_MS * 14) / 24)
      .toISOString()
      .slice(0, 10)
    const each = (outcome: string, reason?: string) =>
      sent.map(({ key }) => ({
        workoutId: workoutIdOf(athleteId, String(key)),
        outcome,
        reason,
        inTime: outcome === 'sent' && String(key).slice(0, 10) > begun,
      }))
    expect(ended).toEqual(
      expect.arrayContaining([
        ...each('failed', 'unreachable'),
        ...each('sent'),
      ])
    )
    expect(ended).toHaveLength(2 * sent.length)
    // Grafana counts each failure against the objective, even one a later run sent in time.
    const inTime = each('sent').filter((delivery) => delivery.inTime).length
    expect(await countedBy(environment, 'workout_on_watch', lines)).toEqual({
      good: inTime,
      bad: 2 * sent.length - inTime,
    })
  })

  it("reaches the phone with the next Update, as each of the plan's Workouts' status", async () => {
    const response = await athletes.as(USER, '/v1/updates')
    const page = UpdatePage.parse(await response.json())

    const workouts = new Map(
      (page.seasonPlans?.current?.phases ?? [])
        .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
        .map((workout) => [workout.id, workout.date])
    )
    const delivered = page.deliveries ?? []
    expect(delivered.length).toBeGreaterThan(0)
    for (const delivery of delivered) {
      expect(delivery.status).toBe('sent')
      expect(workouts.get(delivery.workoutId)).toBe(delivery.date)
    }
  })

  it('leaves nothing of theirs still to come on the calendar once the Athlete erases their account, even if Intervals.icu was down at first', async () => {
    const user = 'user_erased_from_the_watch'
    const erased = await athletes.connectAs(user)
    await athletes.importEnded(erased)
    // The run connecting started, so it cannot put off the approval's run until the queue retries it.
    await leaseFreed(ownerUrl, erased.athleteId)
    const versionId = await watch.approvePlan(user, AVAILABILITY)
    const planned = await watch.plannedFor(versionId)
    await deliveriesAre(
      (rows) =>
        rows.length === planned.length &&
        rows.every(({ status }) => status === 'sent'),
      erased.athleteId
    )
    // A run marks its Workouts sent before it lets go of the lease, and erasing meanwhile is put off.
    await leaseFreed(ownerUrl, erased.athleteId)
    await athletes.fake('/_fake/events/fail', { status: 503, times: 1 })

    const delayed = await athletes.as(user, '/v1/me', { method: 'DELETE' })
    const whileDown = await watch.eventsOf(erased.athleteId)
    const erasing = await athletes.as(user, '/v1/me', { method: 'DELETE' })

    expect(planned.length).toBeGreaterThan(0)
    expect(delayed.status).toBe(503)
    expect(whileDown).toHaveLength(planned.length)
    expect(erasing.status).toBe(200)
    expect(await watch.eventsOf(erased.athleteId)).toEqual([])
  })

  it('takes its events still to come off the calendar when the Athlete disconnects', async () => {
    // The queue retries the first test's failed run about two seconds later, and disconnecting while it holds the lease leaves the events.
    await waitForRows(
      ownerUrl,
      `select id from outbox.messages where athlete_id = '${athleteId}' and type = 'deliver workouts'
       and id not in (select message_id from outbox.handled_messages)`,
      (rows) => rows.length === 0
    )
    expect(await watch.eventsOf(athleteId)).not.toEqual([])

    const response = await athletes.as(USER, '/v1/providers/intervals', {
      method: 'DELETE',
    })

    expect(response.status).toBe(200)
    expect(await watch.eventsOf(athleteId)).toEqual([])
  })
})
