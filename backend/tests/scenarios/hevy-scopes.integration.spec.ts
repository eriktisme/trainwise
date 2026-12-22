import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Athlete, HevyAuthorization, HevyConnection } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { approveAt } from '@/tests/intervals'
import { asOwner, leaseFreed, waitForRows } from '@/tests/jobs'
import { command, sendCommands, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const USER = 'user_with_a_narrow_hevy_app'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
})

const manual = (input: string) => fetch(input, { redirect: 'manual' })

const connectHevy = async () => {
  const started = await athletes.as(USER, '/v1/providers/hevy/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = HevyAuthorization.parse(await started.json())
  const back = await manual((await approveAt(authorizeUrl, manual)).toString())
  const intoApp = new URL(back.headers.get('Location') ?? '').searchParams
  const connected = await athletes.as(USER, '/v1/providers/hevy', {
    method: 'PUT',
    body: JSON.stringify({
      code: intoApp.get('code'),
      state: intoApp.get('state'),
    }),
  })
  expect(HevyConnection.parse(await connected.json()).status).toBe('connected')
}

describe('a Hevy app without a scope TrainWise uses', () => {
  it('keeps the Connection when Hevy refuses the exercise list, so strength sessions still go to Hevy and finished ones come back', async () => {
    // As the production app was made: workouts and routines, but no exercises.
    await athletes.fake('/_fake/hevy/scopes', {
      scopes: ['read-workout', 'modify-routine'],
    })
    const athleteId = Athlete.parse(
      await (await athletes.as(USER, '/v1/me')).json()
    ).id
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

    await connectHevy()
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and m.type = 'sync hevy exercises'`,
      (rows) => rows.length > 0
    )
    const [next] = await waitForRows(
      ownerUrl,
      `select key, status from providers.deliveries where athlete_id = '${athleteId}' and provider = 'hevy' order by key`,
      (rows) =>
        rows.length === 2 && rows.every(({ status }) => status === 'sent')
    )

    const date = String(next?.key).slice(0, 10)
    await athletes.fake('/_fake/hevy/workouts', {
      startTime: `${date}T17:00:00Z`,
      minutes: 35,
    })
    expect(
      await athletes.fake('/_fake/hevy/webhooks/send', {
        to: `${environment.services.api?.url}/providers/hevy/webhook`,
      })
    ).toEqual({ status: 200 })
    await waitForRows(
      ownerUrl,
      `select 1 from training.activities where athlete_id = '${athleteId}' and provider = 'hevy'`,
      (rows) => rows.length === 1
    )

    expect(
      HevyConnection.parse(
        await (await athletes.as(USER, '/v1/providers/hevy')).json()
      ).status
    ).toBe('connected')
    const [copy] = await asOwner(
      ownerUrl,
      `select count(*)::int as exercises from providers.hevy_exercises where athlete_id = $1`,
      [athleteId]
    )
    expect(copy).toEqual({ exercises: 0 })
  })
})

describe('leaving Hevy', () => {
  it('works even when Hevy answers a token renewal in a shape TrainWise does not know', async () => {
    const athleteId = Athlete.parse(
      await (await athletes.as(USER, '/v1/me')).json()
    ).id
    await leaseFreed(ownerUrl, athleteId)
    await asOwner(
      ownerUrl,
      `update providers.connections set expires_at = now() where athlete_id = $1 and provider = 'hevy'`,
      [athleteId]
    )
    await athletes.fake('/_fake/hevy/fail', { status: 200, times: 1 })

    const left = await athletes.as(USER, '/v1/providers/hevy', {
      method: 'DELETE',
    })

    expect(left.status).toBe(200)
    expect(HevyConnection.parse(await left.json()).status).toBe('not connected')
    const kept = await asOwner(
      ownerUrl,
      `select 1 from providers.connections where athlete_id = $1 and provider = 'hevy'`,
      [athleteId]
    )
    expect(kept).toEqual([])
  })
})
