import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { type CommandPayload, UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { workoutIdOf } from '@/domain/contexts/planning'
import type { SeasonPlan } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed, runCron, waitForRows } from '@/tests/jobs'
import { objectiveLines } from '@/tests/logs'
import { countedBy } from '@/tests/objectives'
import {
  AVAILABILITY,
  command,
  currentVersionOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_on_the_watch'
const DAY_MS = 24 * 60 * 60 * 1000

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  // A week back, so no Activity falls in the plan's first week and fills it, whatever day the test runs.
  await athletes.fake('/_fake/history', { count: 3, daysBack: 7 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
})

// Drafts from this Availability and approves it, as the phone does.
const approvePlan = async (
  availability: CommandPayload<'setAvailability'>,
  user = USER
) => {
  const id = uuidv7()
  const answers = await sendCommands(environment, clerk, user, [
    command('setAvailability', availability),
    command('draftSeasonPlan', { id, startsOn: today() }),
    command('approveSeasonPlan', { id }),
  ])
  expect(answers.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
  ])
  // Not always the Draft: one changing a day up to today is approved with that day kept.
  return String(await currentVersionOf(ownerUrl, user))
}

// The runs and rides the approved plan holds for the seven days not yet begun anywhere but in the furthest east.
const plannedOnTheWatch = async (versionId: string) => {
  const [row] = await asOwner(
    ownerUrl,
    'select plan from planning.season_plan_versions where id = $1',
    [versionId]
  )
  const plan = row?.plan as SeasonPlan
  const from = new Date(Date.now() + (DAY_MS * 14) / 24)
    .toISOString()
    .slice(0, 10)
  const to = new Date(Date.now() + 6 * DAY_MS + (DAY_MS * 14) / 24)
    .toISOString()
    .slice(0, 10)
  return plan.phases
    .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
    .filter(
      (workout) =>
        (workout.sport === 'running' || workout.sport === 'cycling') &&
        workout.kind !== 'goal-event' &&
        workout.date >= from &&
        workout.date <= to
    )
    .map((workout) => ({
      date: `${workout.date}T00:00:00`,
      type: workout.sport === 'running' ? 'Run' : 'Ride',
      minutes: 'minutes' in workout ? workout.minutes : 0,
    }))
    .toSorted(byDay)
}

type OnTheWatch = { date: string; type: string; minutes: number }

const byDay = (a: OnTheWatch, b: OnTheWatch) =>
  `${a.date} ${a.type} ${a.minutes}` < `${b.date} ${b.type} ${b.minutes}`
    ? -1
    : 1

const calendar = async () => {
  const { events } = (await athletes.fake('/_fake/events')) as {
    events: {
      id: number
      external_id: string | null
      start_date_local: string
      type: string
      moving_time: number
    }[]
  }
  return events
}

// Only the Athlete's own: the fake holds every calendar.
const eventsOf = async (athlete = athleteId) =>
  (await calendar()).filter(({ external_id }) =>
    external_id?.startsWith(`trainwise:${athlete}:`)
  )

const onCalendar = async () =>
  (await eventsOf())
    .map((event) => ({
      date: event.start_date_local,
      type: event.type,
      minutes: event.moving_time / 60,
    }))
    .toSorted(byDay)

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

    const versionId = await approvePlan(AVAILABILITY)
    const planned = await plannedOnTheWatch(versionId)
    const failed = await deliveriesAre(
      (rows) =>
        rows.length === planned.length &&
        rows.every(({ status }) => status === 'failed')
    )
    const afterFailure = await onCalendar()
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
    expect(await onCalendar()).toEqual(planned)
    expect(
      sent.map(({ event_id }) => Number(event_id)).toSorted((a, b) => a - b)
    ).toEqual((await eventsOf()).map(({ id }) => id).toSorted((a, b) => a - b))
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

  it('moves to the days of a newly approved plan: changed Workouts are updated there and removed ones deleted', async () => {
    const versionId = await approvePlan({
      ...AVAILABILITY,
      preferredDays: [
        { day: 'monday', times: ['evening'] },
        { day: 'wednesday', times: ['evening'] },
        { day: 'saturday', times: ['morning'] },
      ],
    })
    const planned = await plannedOnTheWatch(versionId)

    // The message this approval recorded, the newest, has been handled.
    await waitForRows(
      ownerUrl,
      `select h.message_id from outbox.messages m
       left join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and m.type = 'deliver workouts'
       order by m.created_at desc, m.id desc limit 1`,
      ([newest]) => newest?.message_id !== null && newest !== undefined
    )

    expect(await onCalendar()).toEqual(planned)
    expect(
      (await deliveriesAre(() => true)).map(({ status }) => status)
    ).toEqual(planned.map(() => 'sent'))
  })

  it('leaves nothing of theirs still to come on the calendar once the Athlete erases their account, even if Intervals.icu was down at first', async () => {
    const user = 'user_erased_from_the_watch'
    const erased = await athletes.connectAs(user)
    await athletes.importEnded(erased)
    // The run connecting started, so it cannot put off the approval's run until the queue retries it.
    await leaseFreed(ownerUrl, erased.athleteId)
    const versionId = await approvePlan(AVAILABILITY, user)
    const planned = await plannedOnTheWatch(versionId)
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
    const whileDown = await eventsOf(erased.athleteId)
    const erasing = await athletes.as(user, '/v1/me', { method: 'DELETE' })

    expect(planned.length).toBeGreaterThan(0)
    expect(delayed.status).toBe(503)
    expect(whileDown).toHaveLength(planned.length)
    expect(erasing.status).toBe(200)
    expect(await eventsOf(erased.athleteId)).toEqual([])
  })

  it('takes its events still to come off the calendar when the Athlete disconnects', async () => {
    expect(await eventsOf()).not.toEqual([])

    const response = await athletes.as(USER, '/v1/providers/intervals', {
      method: 'DELETE',
    })

    expect(response.status).toBe(200)
    expect(await eventsOf()).toEqual([])
  })
})
