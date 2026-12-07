import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivitiesFrom } from '@/domain/contexts/training'
import { connect } from '@/domain/db/connection'
import { syntheticAthlete } from '@/domain/simulation/roster'
import {
  seasonFor,
  seedSyntheticAthletes,
  syntheticUsers,
} from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase, withSeedConnections } from '@/tests/database'

const clerk = await localClerk()
let environment: TestEnvironment

const SEEDED = 'user_updates_seeded'
// More than a page of 1,000 together with the season, as a full history brings, so an Update takes several pages.
const IMPORTED = 1200

const SEASON = {
  seed: 'updates-spec',
  endsOn: new Date('2026-12-07T00:00:00Z'),
}

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(
      connections,
      syntheticUsers(`two-event=${SEEDED}`),
      SEASON
    )
  )
  const connection = await connect(database.workerUrl)
  try {
    await connection.asUser(SEEDED, async (user) =>
      recordActivitiesFrom(
        await signIn(user),
        'intervals.icu',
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
    )
  } finally {
    await connection.close()
  }
})

const page = async (
  userId: string,
  cursor: string | null
): Promise<UpdatePage> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const query = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`
  const response = await fetch(`${url}/v1/updates${query}`, {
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
    const season = seasonFor(syntheticAthlete('two-event'), SEEDED, SEASON)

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
