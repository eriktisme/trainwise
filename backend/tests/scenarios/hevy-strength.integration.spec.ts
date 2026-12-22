import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  HevyAuthorization,
  HevyConnection,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { rowsOf } from '@/tests/erasure'
import { FAKE_HEVY_USER } from '@/tests/fake-intervals/hevy'
import { importing } from '@/tests/importing'
import { approveAt } from '@/tests/intervals'
import { asOwner, leaseFreed, runCron, waitForRows } from '@/tests/jobs'
import { command, sendCommands, today } from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
const USER = 'user_in_the_gym'
const OTHER = 'user_next_door'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  athleteId = Athlete.parse(await (await athletes.as(USER, '/v1/me')).json()).id
  // Two sessions on Tuesdays and Thursdays and a gym, so the plan holds strength.
  const id = uuidv7()
  await sendCommands(environment, clerk, USER, [
    command('answerConsent', {
      consent: 'health data',
      agreed: true,
      wording: 1,
    }),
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

const hevy = async (
  userId: string,
  method: 'GET' | 'PUT' | 'DELETE',
  body?: { code: string; state: string }
) => {
  const response = await athletes.as(userId, '/v1/providers/hevy', {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

// Follows no redirect, as the phone's browser hands each one to whoever registered the address.
const manual = (input: string) => fetch(input, { redirect: 'manual' })

/** Lets TrainWise into Hevy as a phone does, and answers what the API handed back to the app. */
const approveHevy = async (userId: string) => {
  const started = await athletes.as(userId, '/v1/providers/hevy/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = HevyAuthorization.parse(await started.json())
  const backAtApi = await approveAt(authorizeUrl, manual)
  const intoApp = new URL(
    (await manual(backAtApi.toString())).headers.get('Location') ?? ''
  )
  return {
    intoApp,
    code: intoApp.searchParams.get('code') ?? '',
    state: intoApp.searchParams.get('state') ?? '',
  }
}

const sendWebhook = (secret?: string) =>
  athletes.fake('/_fake/hevy/webhooks/send', {
    to: `${environment.services.api?.url}/providers/hevy/webhook`,
    ...(secret === undefined ? {} : { secret }),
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
  it('connects through Hevy, refuses a code Hevy did not give or a state for someone else, and shows it to no other Athlete', async () => {
    const approved = await approveHevy(USER)
    expect(`${approved.intoApp.protocol}//${approved.intoApp.host}`).toBe(
      'trainwise://hevy'
    )
    expect(
      await hevy(USER, 'PUT', { code: 'not-a-code', state: approved.state })
    ).toEqual({ status: 409, body: { error: 'refused' } })
    expect((await hevy(OTHER, 'PUT', approved)).body).toEqual({
      error: 'expired',
    })
    const connected = await hevy(USER, 'PUT', approved)
    expect(HevyConnection.parse(connected.body).status).toBe('connected')
    // Another Athlete's disconnect reaches only their own, which is none.
    expect((await hevy(OTHER, 'DELETE')).body).toEqual({
      status: 'not connected',
    })
    expect((await hevy(OTHER, 'GET')).body).toEqual({ status: 'not connected' })
    expect((await hevy(USER, 'GET')).body).toMatchObject({
      status: 'connected',
    })
  })

  it('puts the next two in the TrainWise folder once, even when sent again after TrainWise lost their IDs', async () => {
    const sent = await sentToHevy()
    const first = await inHevy()
    expect(first.folders).toBe(1)
    expect(new Set(first.routines.map(({ id }) => id))).toEqual(
      new Set(sent.map(({ event_id }) => event_id))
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

  it("reads a finished workout back once Hevy's signed webhook says it was saved, matched to its strength Workout", async () => {
    const [next] = await sentToHevy()
    const date = String(next?.key).slice(0, 10)
    await athletes.fake('/_fake/hevy/workouts', {
      startTime: `${date}T17:00:00Z`,
      minutes: 35,
    })
    expect(await sendWebhook('not-the-client-secret')).toEqual({ status: 401 })
    expect(await sendWebhook()).toEqual({ status: 200 })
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
    // The phone is sent what was lifted: each exercise's warm-up, then the sets the routine planned.
    const page = UpdatePage.parse(
      await (await athletes.as(USER, '/v1/updates')).json()
    )
    const done = page.activities.changed.find(
      (activity) => activity.provider === 'hevy'
    )
    expect(done?.exercises?.length).toBeGreaterThan(0)
    for (const exercise of done?.exercises ?? []) {
      expect(exercise.hevyTemplateId).not.toBeNull()
      expect(exercise.sets[0]?.kind).toBe('warm-up')
      expect(
        exercise.sets
          .slice(1)
          .every(
            (set) =>
              set.kind === 'working' && (set.reps ?? set.seconds) !== null
          )
      ).toBe(true)
    }

    // One stored before exercises were kept gets them the next time Hevy is read.
    // That read comes from the next workout saved: the same workout's webhook again asks for none, by design.
    const [stored] = await asOwner(
      ownerUrl,
      `update training.activities set exercises = null where athlete_id = $1 and provider = 'hevy' returning id`,
      [athleteId]
    )
    await athletes.fake('/_fake/hevy/workouts', {
      title: 'Evening core',
      minutes: 20,
      exercises: [],
    })
    expect(await sendWebhook()).toEqual({ status: 200 })
    await waitForRows(
      ownerUrl,
      `select exercises from training.activities where athlete_id = '${athleteId}' and id = '${stored?.id}'`,
      (rows) => rows[0]?.exercises !== null
    )
  })

  it('disconnecting empties its routines and leaves no token or routine ID behind', async () => {
    await sentToHevy()
    await leaseFreed(ownerUrl, athleteId)
    expect((await hevy(USER, 'DELETE')).body).toEqual({
      status: 'not connected',
    })
    expect((await inHevy()).routines.map(({ title }) => title)).toEqual([
      'TrainWise: disconnected',
      'TrainWise: disconnected',
    ])
    const [left] = await asOwner(
      ownerUrl,
      `select
         (select count(*)::int from providers.connections where athlete_id = $1 and provider = 'hevy') as tokens,
         (select count(*)::int from providers.hevy_routines where athlete_id = $1) as routines`,
      [athleteId]
    )
    expect(left).toEqual({ tokens: 0, routines: 0 })
  })

  it('keeps both tokens sealed, and erasing the account leaves none of them behind', async () => {
    await hevy(USER, 'PUT', await approveHevy(USER))
    const [stored] = await asOwner(
      ownerUrl,
      `select sealed_access_token, sealed_refresh_token from providers.connections where athlete_id = $1 and provider = 'hevy'`,
      [athleteId]
    )
    for (const sealed of [
      stored?.sealed_access_token,
      stored?.sealed_refresh_token,
    ]) {
      expect(sealed).toMatch(/^v1\./)
      expect(sealed).not.toContain('hevy-')
    }

    await sentToHevy()
    await leaseFreed(ownerUrl, athleteId)
    expect(
      (await athletes.as(USER, '/v1/me', { method: 'DELETE' })).status
    ).toBe(200)
    const left = await rowsOf(ownerUrl, athleteId, [])
    expect(left['providers.connections']).toBe(0)
    expect(left['providers.hevy_routines']).toBe(0)
  })
})
