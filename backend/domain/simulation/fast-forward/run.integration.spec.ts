import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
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
const SEASON = { seed: '5', weeks: 2, startsOn: '2026-01-05' } as const

describe('a fast-forwarded season through Postgres', () => {
  it('makes the same decisions as one kept in memory', async () => {
    const athlete = syntheticAthlete('time-crunched')

    const reports = await connection.asUser(
      'user_fast_forward',
      async (user) => {
        const scope = await signIn(user)
        const inMemory = await fastForward(athlete, {
          ...SEASON,
          athleteId: scope.athleteId,
        })
        const throughPostgres = await fastForward(athlete, {
          ...SEASON,
          athleteId: scope.athleteId,
          planning: () => ({
            seasonPlans: postgresAthletesSeasonPlans(scope),
            proposals: postgresAthletesProposals(scope),
            workoutsPlanned: (from, until) =>
              workoutsPlannedBetween(scope, from, until),
          }),
        })
        return {
          inMemory: renderSeason(inMemory),
          throughPostgres: renderSeason(throughPostgres),
        }
      }
    )

    expect(reports.inMemory).toContain('easier day Proposal drafted')
    expect(reports.inMemory).toContain('missed workouts Proposal drafted')
    expect(reports.throughPostgres).toBe(reports.inMemory)
  })
})
