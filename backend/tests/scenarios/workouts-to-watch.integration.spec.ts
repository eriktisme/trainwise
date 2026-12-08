import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { CommandPayload } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import type { SeasonPlan } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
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
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
  const connection = await athletes.connectAs(USER)
  athleteId = connection.athleteId
  await athletes.importEnded(connection)
})

// Drafts from this Availability and approves it, as the phone does.
const approvePlan = async (availability: CommandPayload<'setAvailability'>) => {
  const id = uuidv7()
  const answers = await sendCommands(environment, clerk, USER, [
    command('setAvailability', availability),
    command('draftSeasonPlan', { id, startsOn: today() }),
    command('approveSeasonPlan', { id }),
  ])
  expect(answers.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
  ])
  return id
}

// The runs and rides the approved plan holds for today and the six days after, wherever the Athlete is.
const plannedOnTheWatch = async (versionId: string) => {
  const [row] = await asOwner(
    ownerUrl,
    'select plan from planning.season_plan_versions where id = $1',
    [versionId]
  )
  const plan = row?.plan as SeasonPlan
  const from = new Date(Date.now() - DAY_MS / 2).toISOString().slice(0, 10)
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
      start_date_local: string
      type: string
      moving_time: number
    }[]
  }
  return events
}

const onCalendar = async () =>
  (await calendar())
    .map((event) => ({
      date: event.start_date_local,
      type: event.type,
      minutes: event.moving_time / 60,
    }))
    .toSorted(byDay)

const deliveriesAre = (done: (rows: { status: string }[]) => boolean) =>
  waitForRows(
    ownerUrl,
    `select key, status, failure, event_id from providers.deliveries
     where athlete_id = '${athleteId}' order by key`,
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
    ).toEqual((await calendar()).map(({ id }) => id).toSorted((a, b) => a - b))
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
})
