import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { seedSyntheticAthletes, syntheticUsers } from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase, withSeedConnections } from '@/tests/database'
import { command, sendCommands } from '@/tests/season-plans'

const RISING = 'user_rising_thresholds'
const STEADY = 'user_steady_thresholds'
const DAY = 24 * 60 * 60 * 1000

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  // Two days back, so a ride added today is always newer than any seeded one.
  await withSeedConnections(database, (connections) =>
    seedSyntheticAthletes(
      connections,
      syntheticUsers(`rising=${RISING},two-event=${STEADY}`),
      { seed: 'threshold-proposals', endsOn: new Date(Date.now() - 2 * DAY) }
    )
  )
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const update = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json())
}

const proposalFor = async (sport: string) =>
  (await update(RISING)).thresholdProposals?.find(
    (proposal) => proposal.sport === sport
  )

const answer = async (
  name: 'approveThresholdProposal' | 'declineThresholdProposal',
  id: string
) =>
  (await sendCommands(environment, clerk, RISING, [command(name, { id })]))[0]

describe('Threshold Proposals', () => {
  it('propose the rising Athlete’s faster pace and higher power with the Workouts they set, and nothing for a steady one', async () => {
    const { thresholdProposals, seasonPlans } = await update(RISING)
    const steady = await update(STEADY)

    expect(
      thresholdProposals?.map(({ sport, measure }) => [sport, measure])
    ).toEqual([
      ['running', 'pace'],
      ['cycling', 'power'],
    ])
    for (const proposal of thresholdProposals ?? []) {
      expect(proposal.proposed).toBeGreaterThan(proposal.current * 1.03)
      expect(proposal.evidence.length).toBeGreaterThanOrEqual(3)
      expect(proposal.provider).toBe('intervals.icu')
    }
    const planned = new Set(
      seasonPlans?.current?.phases
        .flatMap((phase) => phase.weeks)
        .flatMap((week) => week.workouts)
        .map(({ id }) => id)
    )
    const rides = thresholdProposals?.[1]?.workoutIds ?? []
    expect(rides.length).toBeGreaterThan(0)
    expect(rides.filter((id) => !planned.has(id))).toEqual([])
    expect(steady.thresholdProposals).toEqual([])
  })

  it('keeps the Threshold when answered, and asks again only once a newer Activity shows it', async () => {
    const thresholdsBefore = (await update(RISING)).thresholds
    const ride = await proposalFor('cycling')
    const run = await proposalFor('running')

    expect(await answer('declineThresholdProposal', ride?.id ?? '')).toEqual({
      id: expect.any(String),
      status: 'accepted',
    })
    expect(await answer('approveThresholdProposal', run?.id ?? '')).toEqual({
      id: expect.any(String),
      status: 'accepted',
    })
    const answered = await update(RISING)
    expect(answered.thresholdProposals).toEqual([])
    expect(answered.thresholds).toEqual(thresholdsBefore)
    expect(
      (await answer('approveThresholdProposal', ride?.id ?? ''))?.status
    ).toBe('refused')

    await worker.asUser(RISING, async (user) =>
      recordActivities(await signIn(user), [
        {
          id: uuidv7(),
          sport: 'cycling',
          name: 'Hard ride',
          startedAt: new Date(Date.now() - 60 * 60 * 1000),
          durationSeconds: 3600,
          distanceMeters: 36_000,
          averageHeartRate: 165,
          averagePower: 300,
          trainingLoad: 100,
          best20MinutePower: 320,
          paceByHeartRate: null,
        },
      ])
    )

    const askedAgain = await proposalFor('cycling')
    expect(askedAgain?.id).toBeDefined()
    expect(askedAgain?.id).not.toBe(ride?.id)
    expect(await proposalFor('running')).toBeUndefined()
  })
})
