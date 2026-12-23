import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addInterruption,
  setAvailability,
  signIn,
} from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import { planInputOf } from '@/domain/contexts/planning/adapters/plan-input'
import { daysPlannedBetween } from '@/domain/contexts/planning/queries/workouts'
import { postgresAthletesProposals } from '@/domain/contexts/planning/adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from '@/domain/contexts/planning/adapters/season-plans-postgres'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { dayIn } from '@/domain/platform/time-zone'
import { migratedDatabase } from '@/tests/database'

import { syntheticAthlete } from '../roster'
import { simulateSeason } from '../season'
import { momentAt } from './clock'
import { renderSeason } from './report'
import { fastForward, HISTORY_WEEKS } from './run'

let connection: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  connection = await connect((await migratedDatabase(environment)).workerUrl)
})

afterAll(async () => {
  await connection.close()
})

// Two weeks in which time-crunched gets an easier day, a Proposal for what they missed and a quiet skip.
const SEASON = {
  seed: '5',
  weeks: 2,
  startsOn: '2026-01-05',
  through: '2026-01-18',
} as const

const throughPostgres = (user: string) =>
  connection.asUser(user, async (scope) => {
    const athlete = await signIn(scope)
    return renderSeason(
      await fastForward(syntheticAthlete('time-crunched'), {
        ...SEASON,
        athleteId: athlete.athleteId,
        planning: () => ({
          seasonPlans: postgresAthletesSeasonPlans(athlete),
          proposals: postgresAthletesProposals(athlete),
          workoutsPlanned: (from, until) =>
            workoutsPlannedBetween(athlete, from, until),
          daysPlanned: (from, until) =>
            daysPlannedBetween(athlete, from, until),
        }),
      })
    )
  })

describe('a fast-forwarded season through Postgres', () => {
  it('makes the same decisions as one kept in memory, for each Athlete it runs for', async () => {
    const inMemory = renderSeason(
      await fastForward(syntheticAthlete('time-crunched'), SEASON)
    )

    expect(inMemory).toContain('easier day Proposal drafted')
    expect(inMemory).toContain('missed workouts Proposal drafted')
    expect(await throughPostgres('user_fast_forward')).toBe(inMemory)
    // The same season stored for a second Athlete shares no row with the first.
    expect(await throughPostgres('user_fast_forward_again')).toBe(inMemory)
  })
})

describe("a fast-forwarded season's first plan", () => {
  it('reads the history production reads from the same Activities, for an Athlete west of UTC', async () => {
    const athlete = {
      ...syntheticAthlete('time-crunched'),
      timeZone: 'America/Los_Angeles',
    }
    const { seed, weeks, startsOn } = SEASON
    const simulation = await fastForward(athlete, {
      ...SEASON,
      through: startsOn,
    })
    const first = simulation.observations.find(
      (each) => each.kind === 'season plan'
    )
    // The weeks fastForward runs before the season, stored as Intervals.icu would, with each Activity's own day.
    const history = simulateSeason(athlete, {
      seed,
      endsOn: momentAt(startsOn, 0, athlete.timeZone),
      weeks: HISTORY_WEEKS,
      ofWeeks: HISTORY_WEEKS + weeks,
    }).activities.map((activity) => ({
      ...activity,
      startedOn: dayIn(activity.startedAt, athlete.timeZone),
    }))
    const production = await connection.asUser(
      'user_fast_forward_west',
      async (scope) => {
        const stored = await signIn(scope)
        await setAvailability(stored, athlete.availability)
        await recordActivities(stored, history)
        return planInputOf(stored)(startsOn)
      }
    )

    // A late Sunday run in Los Angeles, already Monday, the first day, in UTC.
    expect(production?.recentActivities.at(-1)?.on).toBe('2026-01-04')
    expect(
      first?.kind === 'season plan' && first.version.input.recentActivities
    ).toEqual(production?.recentActivities)
    expect(production?.recentRuns?.length).toBeGreaterThan(0)
    expect(
      first?.kind === 'season plan' && first.version.input.recentRuns
    ).toEqual(production?.recentRuns)
  })

  it('reads the training before time off for a plan drafted during its return, however long ago', async () => {
    const athlete = syntheticAthlete('time-crunched')
    const { activities } = simulateSeason(athlete, {
      seed: SEASON.seed,
      endsOn: momentAt('2025-11-10', 0, athlete.timeZone),
      weeks: 4,
      ofWeeks: 6,
    })
    const drafted = await connection.asUser(
      'user_back_from_time_off',
      async (scope) => {
        const stored = await signIn(scope)
        await setAvailability(stored, athlete.availability)
        await recordActivities(
          stored,
          activities.map((activity) => ({
            ...activity,
            startedOn: dayIn(activity.startedAt, athlete.timeZone),
          }))
        )
        await addInterruption(stored, {
          id: '0193a5d0-0000-7000-8000-000000000099',
          type: 'illness',
          startsOn: '2025-11-10',
          endsOn: '2025-12-04',
          restriction: null,
          easeBack: false,
        })
        return planInputOf(stored)('2025-12-29')
      }
    )

    expect(drafted?.recentActivities).toEqual([])
    expect(
      drafted?.beforeTimeOff?.weeklyLoads.reduce((sum, load) => sum + load, 0)
    ).toBeGreaterThan(0)
  })
})
