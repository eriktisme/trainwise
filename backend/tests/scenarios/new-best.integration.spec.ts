import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { keepTimeZone, signIn } from '@/domain/contexts/athletes'
import { insightsOf, noticeInsights } from '@/domain/contexts/coaching'
import {
  activitiesToMeasure,
  hideBests,
  type MeasuredActivity,
  recordActivities,
  recordActivitiesFrom,
  recordActivityMeasures,
} from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { daysFrom, today } from '@/tests/season-plans'

let worker: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  worker = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(() => worker.close())

const run = (day: string, tenKm: number) => ({
  sport: 'running' as const,
  name: 'Run',
  startedAt: new Date(`${day}T07:00:00Z`),
  durationSeconds: tenKm,
  distanceMeters: 10_000,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: 60,
})

// The Insights on the Athlete's phone after an Update today.
const afterUpdate = (userId: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await noticeInsights(athlete, {
      forecasts: [],
      proposals: [],
      thresholdProposals: [],
      plan: null,
    })
    return insightsOf(athlete)
  })

// Writes what measuring found, as measuring does, and answers what still waits to be measured.
const measured = (userId: string, found: MeasuredActivity) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    await recordActivityMeasures(athlete, 'intervals.icu', [found])
    return activitiesToMeasure(athlete, 'intervals.icu', 10)
  })

describe('a new best', () => {
  it('waits for every Activity of the year before it to be measured, even when its pace curves fail once, then is a Win raised once', async () => {
    const saturday = uuidv7()
    await worker.asUser('user_new_best', async (user) => {
      const athlete = await signIn(user)
      await keepTimeZone(athlete, 'UTC')
      await recordActivities(athlete, [
        {
          ...run(daysFrom(today(), -60), 2800),
          id: uuidv7(),
          bestEfforts: [{ meters: 10_000, seconds: 2800 }],
        },
        {
          ...run(daysFrom(today(), -2), 2770),
          id: saturday,
          bestEfforts: [{ meters: 10_000, seconds: 2770 }],
        },
      ])
      // Imported from Intervals.icu and not measured yet, so it may hold a faster 10 km.
      await recordActivitiesFrom(
        athlete,
        { provider: 'intervals.icu', account: 'i1' },
        [{ ...run(daysFrom(today(), -30), 2700), providerActivityId: 'i1' }]
      )
    })

    expect(await afterUpdate('user_new_best')).toEqual([])

    // Its pace curves fail once: it waits to be measured again, one try more, and still holds the Win back.
    const waiting = await measured('user_new_best', {
      providerActivityId: 'i1',
      paceFailed: true,
    })

    expect(waiting).toMatchObject([{ providerActivityId: 'i1', paceTries: 1 }])
    expect(await afterUpdate('user_new_best')).toEqual([])

    await measured('user_new_best', {
      providerActivityId: 'i1',
      bestEfforts: [{ meters: 10_000, seconds: 2790 }],
    })
    const [win] = await afterUpdate('user_new_best')

    expect(win).toMatchObject({
      kind: 'new-best',
      subject: saturday,
      reason: {
        code: 'best-set',
        params: { measure: 10_000, value: 2770, was: 2790 },
      },
    })
    expect(await afterUpdate('user_new_best')).toEqual([win])

    // Hidden as a false best, all of it or its 10 km alone, it passes at the next Update; shown again, the same Win comes back.
    const hide = (given: { hidden: boolean; measure?: number }) =>
      worker.asUser('user_new_best', async (user) =>
        hideBests(await signIn(user), { activityId: saturday, ...given })
      )
    for (const measure of [{}, { measure: 10_000 }]) {
      await hide({ hidden: true, ...measure })
      expect(await afterUpdate('user_new_best')).toEqual([])
      await hide({ hidden: false, ...measure })
      expect(await afterUpdate('user_new_best')).toEqual([win])
    }
  })
})
