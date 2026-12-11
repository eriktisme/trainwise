import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import { daysPlannedBetween } from '@/domain/contexts/planning/queries/workouts'
import { postgresAthletesProposals } from '@/domain/contexts/planning/adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from '@/domain/contexts/planning/adapters/season-plans-postgres'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'

import { syntheticAthlete } from '../roster'
import { renderSeason } from './report'
import { fastForward } from './run'

let connection: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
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
