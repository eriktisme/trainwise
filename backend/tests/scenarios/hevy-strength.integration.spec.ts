import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { FAKE_HEVY_KEY, FAKE_HEVY_USER } from '@/tests/fake-intervals/hevy'
import { importing } from '@/tests/importing'
import { asOwner, leaseFreed, runCron, waitForRows } from '@/tests/jobs'
import { command, sendCommands, today } from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_in_the_gym'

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
  athleteId = Athlete.parse(await (await athletes.as(USER, '/v1/me')).json()).id
  await athletes.as(USER, '/v1/providers/hevy', {
    method: 'PUT',
    body: JSON.stringify({ apiKey: FAKE_HEVY_KEY }),
  })
  // Two sessions on Tuesdays and Thursdays and a gym, so the plan holds strength.
  const id = uuidv7()
  await sendCommands(environment, clerk, USER, [
    command('setAvailability', {
      hoursPerWeek: 6,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'thursday', times: ['evening'] },
        { day: 'sunday', times: ['morning'] },
      ],
      doubleDays: ['tuesday', 'thursday'],
      gymAccess: true,
    }),
    command('draftSeasonPlan', { id, startsOn: today() }),
    command('approveSeasonPlan', { id }),
  ])
})

type Routine = { id: string; user: string; title: string; folder_id: number }

const inHevy = async () => {
  const { folders, routines } = (await athletes.fake(
    '/_fake/hevy/routines'
  )) as {
    folders: { id: number; user: string; title: string }[]
    routines: Routine[]
  }
  const folder = folders.filter(
    ({ user, title }) => user === FAKE_HEVY_USER && title === 'TrainWise'
  )
  return {
    folders: folder.length,
    routines: routines
      .filter(({ folder_id }) => folder_id === folder[0]?.id)
      .map(({ id, title }) => ({ id, title })),
  }
}

const sentToHevy = () =>
  waitForRows(
    ownerUrl,
    `select d.key, d.status, d.event_id from providers.deliveries d
     join providers.hevy_routines r on r.athlete_id = d.athlete_id and r.routine_id = d.event_id
     where d.athlete_id = '${athleteId}' and d.provider = 'hevy' and r.content is not null
     order by d.key`,
    (rows) => rows.length === 2 && rows.every(({ status }) => status === 'sent')
  )

describe('strength sessions in Hevy', () => {
  it('puts the next two in the TrainWise folder once, even when sent again after TrainWise lost their IDs', async () => {
    const sent = await sentToHevy()
    const first = await inHevy()
    expect(first.folders).toBe(1)
    expect(first.routines.map(({ id }) => id).toSorted()).toEqual(
      sent.map(({ event_id }) => event_id).toSorted()
    )
    for (const { title } of first.routines)
      expect(title).toMatch(/^\w{3} \d{1,2} \w{3} · Strength/)

    // As if every answer was lost: TrainWise forgets the routines, and the nightly run sends again.
    await asOwner(
      ownerUrl,
      `delete from providers.hevy_routines where athlete_id = $1`,
      [athleteId]
    )
    await runCron(environment, NIGHTLY)
    await sentToHevy()
    await leaseFreed(ownerUrl, athleteId)
    expect(await inHevy()).toEqual(first)
  })

  it('reads a finished workout back as an Activity matched to its strength Workout', async () => {
    const [next] = await sentToHevy()
    const date = String(next?.key).slice(0, 10)
    await athletes.fake('/_fake/hevy/workouts', {
      startTime: `${date}T17:00:00Z`,
      minutes: 35,
    })
    // Hevy sends no webhooks, so the phone asking for an Update is what looks.
    await athletes.updateOf(USER)
    const [matched] = await waitForRows(
      ownerUrl,
      `select a.sport, m.status, m.workout_date::text as workout_date from training.activities a
       join training.activity_matches m on m.activity_id = a.id
       where a.athlete_id = '${athleteId}' and a.provider = 'hevy'`,
      (rows) => rows[0]?.status === 'matched'
    )
    expect(matched).toEqual({
      sport: 'strength',
      status: 'matched',
      workout_date: date,
    })
  })

  it('disconnecting empties its routines and leaves no key or routine ID behind', async () => {
    await sentToHevy()
    await leaseFreed(ownerUrl, athleteId)
    const response = await athletes.as(USER, '/v1/providers/hevy', {
      method: 'DELETE',
    })
    expect(await response.json()).toEqual({ status: 'not connected' })
    expect((await inHevy()).routines.map(({ title }) => title)).toEqual([
      'TrainWise: disconnected',
      'TrainWise: disconnected',
    ])
    const [left] = await asOwner(
      ownerUrl,
      `select
         (select count(*)::int from providers.connections where athlete_id = $1 and provider = 'hevy') as keys,
         (select count(*)::int from providers.hevy_routines where athlete_id = $1) as routines`,
      [athleteId]
    )
    expect(left).toEqual({ keys: 0, routines: 0 })
  })
})
