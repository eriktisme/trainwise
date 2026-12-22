import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { TIME_ZONE_HEADER } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { messageIdFor } from '@/domain/outbox'
import { dayIn } from '@/domain/platform/time-zone'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const HOURLY = '0 * * * *'
const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

// An Update as the app asks for one, naming the phone's zone when it has one.
const update = async (userId: string, timeZone?: string) => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const response = await fetch(`${url}/v1/updates`, {
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      ...(timeZone === undefined ? {} : { [TIME_ZONE_HEADER]: timeZone }),
    },
  })
  expect(response.status).toBe(200)
}

const timeZoneOf = async (userId: string) =>
  (
    await asOwner(
      ownerUrl,
      `select p.time_zone from athletes.athlete_profiles p
       join athletes.athletes a on a.id = p.athlete_id where a.user_id = $1`,
      [userId]
    )
  )[0]?.time_zone

const approvedPlanFor = async (userId: string): Promise<string> => {
  const plan = uuidv7()
  await sendCommands(environment, clerk, userId, [
    command('setAvailability', AVAILABILITY),
    command('draftSeasonPlan', { id: plan, startsOn: today() }),
    command('approveSeasonPlan', { id: plan }),
  ])
  const [athlete] = await asOwner(
    ownerUrl,
    'select id from athletes.athletes where user_id = $1',
    [userId]
  )
  return String(athlete?.id)
}

// Tokyo is nine hours ahead all year, so its last 04:00 was the last 19:00 UTC; one clock read, since two a tick apart gave 18:00.
const lastFourInTokyo = (): Date => {
  const four = new Date()
  if (four.getUTCHours() < 19) four.setUTCDate(four.getUTCDate() - 1)
  four.setUTCHours(19, 0, 0, 0)
  return four
}

describe("the Athlete's time zone", () => {
  it('is kept from each Update, and an unknown one keeps the last good zone', async () => {
    const userId = 'user_time_zone'

    await update(userId, 'Europe/Amsterdam')
    const sent = await timeZoneOf(userId)
    await update(userId, 'Europe/Atlantis')
    await update(userId)

    expect(sent).toBe('Europe/Amsterdam')
    expect(await timeZoneOf(userId)).toBe('Europe/Amsterdam')
    // Only the change asks for the watch and matching to follow the Athlete's days; matching itself then asks for the Forecasts, whenever it runs.
    expect(
      await asOwner(
        ownerUrl,
        `select m.type from outbox.messages m join athletes.athletes a on a.id = m.athlete_id
         where a.user_id = $1 and m.type <> 'update forecasts' order by m.type`,
        [userId]
      )
    ).toEqual([{ type: 'deliver workouts' }, { type: 'match activities' }])
  })

  it('asks for matching, or with no plan the Forecasts of a Goal Event ahead, at the first hourly run after 04:00 where the Athlete is, and not for one without a zone', async () => {
    const tokyo = await approvedPlanFor('user_in_tokyo')
    const unknown = await approvedPlanFor('user_zone_unknown')
    // Matching asks for a planned Athlete's Forecasts after it, so only one with no plan is asked for them.
    for (const userId of ['user_in_tokyo', 'user_racing_in_tokyo'])
      await sendCommands(environment, clerk, userId, [
        command('addGoalEvent', { ...halfMarathon(), date: inDays(60) }),
      ])
    const [racing] = await asOwner(
      ownerUrl,
      `select id from athletes.athletes where user_id = 'user_racing_in_tokyo'`
    )
    await update('user_in_tokyo', 'Asia/Tokyo')
    await update('user_racing_in_tokyo', 'Asia/Tokyo')
    const matchingOf = (athleteId: string) =>
      asOwner(
        ownerUrl,
        `select id from outbox.messages where type = 'match activities' and athlete_id = $1`,
        [athleteId]
      )
    const before = await matchingOf(unknown)
    const four = lastFourInTokyo()

    await runCron(environment, HOURLY, four)

    const idOf = (kind: string, athleteId: string) =>
      messageIdFor(`${kind}:${athleteId}:${dayIn(four, 'Asia/Tokyo')}`)
    const asked = [
      idOf('match-each-day', tokyo),
      idOf('forecast-each-day', String(racing?.id)),
    ]
    const ids = [...asked, idOf('forecast-each-day', tokyo)]
    expect(
      (
        await waitForRows(
          ownerUrl,
          `select id from outbox.messages where id in (${ids.map((id) => `'${id}'`).join(', ')})`,
          (rows) => rows.length >= 2
        )
      )
        .map(({ id }) => String(id))
        .toSorted((a, b) => a.localeCompare(b))
    ).toEqual(asked.toSorted((a, b) => a.localeCompare(b)))
    expect(await matchingOf(unknown)).toEqual(before)
  })

  it('still asks for matching after 04:00 in an hourly run that could not fail stalled Imports', async () => {
    const athleteId = await approvedPlanFor('user_in_tokyo_too')
    await update('user_in_tokyo_too', 'Asia/Tokyo')
    const four = lastFourInTokyo()
    const imports =
      'select (athlete_id, status, advanced_at) on providers.imports'
    await asOwner(ownerUrl, `revoke ${imports} from trainwise_jobs`)
    try {
      await runCron(environment, HOURLY, four)
    } finally {
      await asOwner(ownerUrl, `grant ${imports} to trainwise_jobs`)
    }

    expect(
      await asOwner(
        ownerUrl,
        'select type from outbox.messages where id = $1',
        [
          messageIdFor(
            `match-each-day:${athleteId}:${dayIn(four, 'Asia/Tokyo')}`
          ),
        ]
      )
    ).toEqual([{ type: 'match activities' }])
  })
})
