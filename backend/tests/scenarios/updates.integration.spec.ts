import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type Availability,
  type Command,
  CommandAnswers,
  FOREGROUND_PARAMETER,
  heldSeasonPlans,
  type Interruption,
  SEASON_PLAN_FORMAT,
  SEASON_PLAN_FORMAT_KNOWN_PARAMETER,
  SEASON_PLAN_FORMAT_PARAMETER,
  STILL_POSSIBLE_PARAMETER,
  TIME_ZONE_HEADER,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  type Activity,
  activitiesOf,
  recordActivitiesFrom,
} from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase, withSeedConnections } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { objectiveLine } from '@/tests/logs'
import { longRunOn } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string
// What seeding gave the Athlete, before the import.
let season: Activity[] = []

const SEEDED = 'user_updates_seeded'
// More than a page of 1,000 together with the season, as a full history brings, so an Update takes several pages.
const IMPORTED = 1200

const SEASON = {
  seed: 'updates-spec',
  endsOn: new Date('2026-12-07T00:00:00Z'),
}

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
  await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(
      connections,
      syntheticUsers(`two-event=${SEEDED}`),
      SEASON
    )
  )
  const connection = await connect(database.workerUrl)
  try {
    await connection.asUser(SEEDED, async (user) => {
      const athlete = await signIn(user)
      season = await activitiesOf(athlete)
      await recordActivitiesFrom(
        athlete,
        { provider: 'intervals.icu', account: 'i100001' },
        Array.from({ length: IMPORTED }, (_, index) => ({
          providerActivityId: `i${index}`,
          sport: 'running' as const,
          name: `Imported ${index}`,
          startedAt: new Date(Date.UTC(2020, 0, 1) + index * 86_400_000),
          durationSeconds: 1800,
          distanceMeters: 5000,
          // One stored before readings were checked, which the contract would refuse as it is.
          averageHeartRate: index === 7 ? 0 : null,
          averagePower: index === 7 ? 0 : null,
          trainingLoad: 30,
        }))
      )
    })
  } finally {
    await connection.close()
  }
})

const apiUrl = (): string => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  return url
}

const page = async (
  userId: string,
  cursor: string | null,
  held?: string,
  // The format of the Versions the phone holds, and the newest its build keeps.
  format?: { held: number; known: number }
): Promise<UpdatePage> => {
  const query = new URLSearchParams({
    ...(cursor === null ? {} : { cursor }),
    ...(held === undefined ? {} : { seasonPlans: held }),
    ...(format === undefined
      ? {}
      : {
          [SEASON_PLAN_FORMAT_PARAMETER]: `${format.held}`,
          [SEASON_PLAN_FORMAT_KNOWN_PARAMETER]: `${format.known}`,
        }),
  }).toString()
  const response = await fetch(`${apiUrl()}/v1/updates?${query}`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

// Follows the cursors until the API says nothing more waits, as the phone does.
const everyPage = async (userId: string): Promise<UpdatePage[]> => {
  const pages = [await page(userId, null)]
  for (let last = pages[0]; last?.hasMore === true; last = pages.at(-1)) {
    const next = await page(userId, last.cursor)
    // A cursor that does not move would have the phone ask forever.
    expect(next.cursor).not.toBe(last.cursor)
    pages.push(next)
  }
  return pages
}

const ids = (pages: readonly UpdatePage[]) =>
  pages.flatMap((each) => each.activities.changed.map(({ id }) => id))

describe('an Update', () => {
  it("gives an Athlete every one of their Activities once, page by page, and nobody else's", async () => {
    const pages = await everyPage(SEEDED)

    const all = ids(pages)
    expect(pages.length).toBeGreaterThan(1)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(season.length + IMPORTED)
    expect(all).toEqual(expect.arrayContaining(season.map(({ id }) => id)))
    // Analytics works out Fitness and Fatigue from these on the phone.
    const sent = pages.flatMap((each) => each.activities.changed)
    const sentAs = (id: string) => sent.find((each) => each.id === id)
    for (const activity of season)
      expect(sentAs(activity.id)).toMatchObject({
        trainingLoad: activity.trainingLoad,
        averageHeartRate: activity.averageHeartRate,
        averagePower: activity.averagePower,
      })
  })

  it("never shows one Athlete another's Activities", async () => {
    expect(ids(await everyPage('user_updates_someone_else'))).toEqual([])
  })

  it('carries on from a cursor with what came after it, and with nothing once caught up', async () => {
    const pages = await everyPage(SEEDED)
    const [first, second] = pages
    if (first === undefined || second === undefined)
      throw new Error('The season fits in one page.')

    const resumed = await page(SEEDED, first.cursor)
    const caughtUp = await page(SEEDED, pages.at(-1)?.cursor ?? null)

    expect(ids([resumed])).toEqual(ids([second]))
    expect(caughtUp.activities.changed).toEqual([])
    expect(caughtUp.hasMore).toBe(false)
  })
})

// Sends Commands as the phone does, and expects TrainWise to accept each.
const send = async (
  userId: string,
  ...changes: Pick<Command, 'name' | 'payload'>[]
): Promise<void> => {
  const response = await fetch(`${apiUrl()}/v1/commands`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      commands: changes.map((change) => ({
        ...change,
        id: uuidv7(),
        createdAt: new Date().toISOString(),
      })),
    }),
  })
  const { answers } = CommandAnswers.parse(await response.json())
  expect(answers.map(({ status }) => status)).toEqual(
    changes.map(() => 'accepted')
  )
}

describe('an Update to a phone with nothing on it', () => {
  it('brings back when the Athlete can train and their time off, none they removed and none of anyone else', async () => {
    const availability: Availability = {
      hoursPerWeek: 6.5,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'saturday', times: ['morning', 'midday'] },
      ],
      doubleDays: ['saturday'],
      gymAccess: false,
    }
    const timeOff: Interruption = {
      id: uuidv7(),
      type: 'injury',
      startsOn: '2026-03-02',
      endsOn: null,
      restriction: 'no-running',
      easeBack: false,
    }
    const mistake: Interruption = {
      id: uuidv7(),
      type: 'busy',
      startsOn: '2026-04-06',
      endsOn: '2026-04-12',
      restriction: null,
      easeBack: true,
    }
    await send(
      'user_updates_time_off',
      { name: 'setAvailability', payload: availability },
      { name: 'addInterruption', payload: timeOff },
      {
        name: 'endInterruption',
        payload: { id: timeOff.id, endsOn: '2026-03-20' },
      },
      { name: 'addInterruption', payload: mistake },
      { name: 'removeInterruption', payload: { id: mistake.id } }
    )

    const [first] = await everyPage('user_updates_time_off')
    const [someoneElse] = await everyPage('user_updates_no_time_off')

    expect(first?.availability).toEqual(availability)
    expect(first?.interruptions).toEqual([{ ...timeOff, endsOn: '2026-03-20' }])
    expect(someoneElse?.availability).toBeNull()
    expect(someoneElse?.interruptions).toEqual([])
  })
})

describe('time off with Sports Still Possible', () => {
  it('reaches a phone that asks for it, and an older phone gets what it can read', async () => {
    const travel: Interruption = {
      id: uuidv7(),
      type: 'travel',
      startsOn: '2026-12-08',
      endsOn: '2026-12-12',
      restriction: null,
      easeBack: false,
      stillPossible: ['running'],
    }
    const gear: Interruption = {
      id: uuidv7(),
      type: 'gear',
      startsOn: '2026-12-19',
      endsOn: '2026-12-27',
      restriction: null,
      easeBack: false,
      stillPossible: ['running'],
    }
    await send(
      'user_updates_still_possible',
      { name: 'addInterruption', payload: travel },
      { name: 'addInterruption', payload: gear }
    )
    const asked = async (query: Record<string, string>) => {
      const response = await fetch(
        `${apiUrl()}/v1/updates?${new URLSearchParams(query).toString()}`,
        {
          headers: {
            Authorization: `Bearer ${await clerk.sessionToken('user_updates_still_possible')}`,
          },
        }
      )
      return UpdatePage.parse(await response.json()).interruptions
    }

    expect(await asked({ [STILL_POSSIBLE_PARAMETER]: '1' })).toEqual([
      travel,
      gear,
    ])
    const { stillPossible: _, ...travelAsBefore } = travel
    expect(await asked({})).toEqual([travelAsBefore])
  })
})

describe('an Update with a Season Plan', () => {
  it('brings the current Season Plan and the newest Draft, and no Version before them', async () => {
    const [first, second, newest] = [uuidv7(), uuidv7(), uuidv7()]
    const today = new Date().toISOString().slice(0, 10)
    await send(
      'user_updates_season_plan',
      {
        name: 'setAvailability',
        payload: {
          hoursPerWeek: 6,
          preferredDays: [
            { day: 'tuesday', times: ['evening'] },
            { day: 'sunday', times: ['morning'] },
          ],
          doubleDays: [],
          gymAccess: false,
        },
      },
      { name: 'draftSeasonPlan', payload: { id: first, startsOn: today } },
      { name: 'approveSeasonPlan', payload: { id: first } },
      { name: 'draftSeasonPlan', payload: { id: second, startsOn: today } },
      { name: 'draftSeasonPlan', payload: { id: newest, startsOn: today } }
    )

    const [plans] = await everyPage('user_updates_season_plan')
    const [none] = await everyPage('user_updates_no_season_plan')

    expect(plans?.seasonPlans?.current).toMatchObject({
      id: first,
      approvedAt: expect.any(String),
      startsOn: today,
    })
    expect(plans?.seasonPlans?.current?.phases.length).toBeGreaterThan(0)
    expect(plans?.seasonPlans?.draft).toMatchObject({
      id: newest,
      basedOnId: first,
      approvedAt: null,
    })
    expect(none?.seasonPlans).toEqual({ current: null, draft: null })
  })

  it('leaves the Season Plans out while the phone already holds them, and sends them again once one changes', async () => {
    const first = uuidv7()
    const today = new Date().toISOString().slice(0, 10)
    await send(
      'user_updates_held_plan',
      {
        name: 'setAvailability',
        payload: {
          hoursPerWeek: 5,
          preferredDays: [{ day: 'saturday', times: ['morning'] }],
          doubleDays: [],
          gymAccess: false,
        },
      },
      { name: 'draftSeasonPlan', payload: { id: first, startsOn: today } }
    )

    const held = await page(
      'user_updates_held_plan',
      null,
      heldSeasonPlans(null, first)
    )
    const stale = await page(
      'user_updates_held_plan',
      null,
      heldSeasonPlans(null, null)
    )
    await send('user_updates_held_plan', {
      name: 'approveSeasonPlan',
      payload: { id: first },
    })
    const approved = await page(
      'user_updates_held_plan',
      null,
      heldSeasonPlans(null, first)
    )

    expect(held.seasonPlans).toBeUndefined()
    expect(stale.seasonPlans?.draft?.id).toBe(first)
    expect(approved.seasonPlans?.current?.id).toBe(first)
  })

  it('sends a held Version again once the phone keeps the format the API sends, and never while it cannot', async () => {
    const user = 'user_updates_held_format'
    const id = uuidv7()
    await send(
      user,
      {
        name: 'setAvailability',
        payload: {
          hoursPerWeek: 5,
          preferredDays: [{ day: 'saturday', times: ['morning'] }],
          doubleDays: [],
          gymAccess: false,
        },
      },
      {
        name: 'draftSeasonPlan',
        payload: { id, startsOn: new Date().toISOString().slice(0, 10) },
      }
    )
    const held = heldSeasonPlans(null, id)
    // A build from before the API's format, holding all it can keep.
    const older = SEASON_PLAN_FORMAT - 1

    const behind = await page(user, null, held, { held: older, known: older })
    const caughtUp = await page(user, null, held, {
      held: older,
      known: SEASON_PLAN_FORMAT,
    })
    const settled = await page(user, null, held, {
      held: SEASON_PLAN_FORMAT,
      known: SEASON_PLAN_FORMAT,
    })

    expect(behind.seasonPlans).toBeUndefined()
    expect(caughtUp.seasonPlans?.draft?.format).toBe(SEASON_PLAN_FORMAT)
    expect(settled.seasonPlans).toBeUndefined()
  })
})

describe('an Update with Missed Workouts', () => {
  it("brings the current Season Plan's, and none from before it began", async () => {
    const user = 'user_updates_missed'
    const plan = uuidv7()
    const today = new Date().toISOString().slice(0, 10)
    await send(
      user,
      {
        name: 'setAvailability',
        payload: {
          hoursPerWeek: 5,
          preferredDays: [{ day: 'saturday', times: ['morning'] }],
          doubleDays: [],
          gymAccess: false,
        },
      },
      { name: 'draftSeasonPlan', payload: { id: plan, startsOn: today } },
      { name: 'approveSeasonPlan', payload: { id: plan } }
    )
    const workout = { id: uuidv7(), date: today }
    const before = '2020-01-06'
    // As matching marks them once a day has ended everywhere.
    await asOwner(
      ownerUrl,
      `insert into training.missed_workouts (workout_id, athlete_id, date, sport)
       select w.id::uuid, a.id, w.date::date, 'running'
       from athletes.athletes a, (values ($2, $3), ($4, $5)) as w(id, date)
       where a.user_id = $1`,
      [user, workout.id, workout.date, uuidv7(), before]
    )

    const [first] = await everyPage(user)

    expect(first?.missedWorkouts).toEqual([
      { workoutId: workout.id, date: workout.date },
    ])
  })
})

// Each statement is a round trip to Postgres every time the app opens, so raising this is a line a pull request shows.
const FOREGROUND_UPDATE_STATEMENTS = 79

describe('a foreground Update', () => {
  it('sends Postgres no more statements than the ceiling', async () => {
    const user = 'user_updates_statements'
    const connection = await connect(workerUrl)
    const athleteId = await connection
      .asUser(user, async (signedIn) => {
        const athlete = await signIn(signedIn)
        await longRunOn(athlete, new Date().toISOString().slice(0, 10))
        return athlete.athleteId
      })
      .finally(() => connection.close())

    const response = await fetch(
      `${apiUrl()}/v1/updates?${FOREGROUND_PARAMETER}=1`,
      {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken(user)}`,
          [TIME_ZONE_HEADER]: 'UTC',
        },
      }
    )

    expect(response.status).toBe(200)
    const answered = await objectiveLine(
      'api',
      'request answered',
      (line) => line.athleteId === athleteId && line.route === '/v1/updates'
    )
    expect(answered.statements).toBeLessThanOrEqual(
      FOREGROUND_UPDATE_STATEMENTS
    )
  })
})
