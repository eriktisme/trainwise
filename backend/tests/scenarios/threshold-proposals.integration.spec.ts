import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import { syntheticAthlete } from '@/domain/simulation/roster'
import {
  seasonFor,
  seedSyntheticAthletes,
  syntheticUsers,
} from '@/domain/simulation/seed'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase, withSeedConnections } from '@/tests/database'
import { command, sendCommands } from '@/tests/season-plans'

const RISING = 'user_rising_thresholds'
const STEADY = 'user_steady_thresholds'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  const season = { seed: 'threshold-proposals', endsOn: new Date() }
  await withSeedConnections(database, async (connections) => {
    await seedSyntheticAthletes(
      connections,
      syntheticUsers(`rising=${RISING},two-event=${STEADY}`),
      season
    )
    // Seeding has them follow a first plan of easy Weeks, so their own hard sessions of those Weeks come on top, as a club's would.
    const hard = seasonFor(
      syntheticAthlete('rising'),
      RISING,
      season
    ).activities.filter(
      ({ name, startedAt }) =>
        (name === 'Threshold run' || name === 'Hard ride') &&
        startedAt.getTime() > Date.now() - 35 * 24 * 60 * 60 * 1000
    )
    await connections.worker.asUser(RISING, async (user) =>
      recordActivities(await signIn(user), hard)
    )
  })
})

const update = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json())
}

// The Insights an Update carries that a Threshold may have moved.
const movedOf = (page: UpdatePage) =>
  (page.insights ?? []).filter(({ kind }) => kind === 'threshold-moved')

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
  it('propose the rising Athlete’s faster pace and higher power with the Workouts they set, with an Insight pointing at each, and nothing for a steady one', async () => {
    const page = await update(RISING)
    const { thresholdProposals, seasonPlans } = page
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
    expect(new Set(movedOf(page).map(({ suggests }) => suggests?.id))).toEqual(
      new Set(thresholdProposals?.map(({ id }) => id))
    )
    expect(movedOf(steady)).toEqual([])
  })

  it('dismisses an Insight on every phone, leaving its Threshold Proposal waiting', async () => {
    const [ride] = movedOf(await update(RISING))
    const dismissed = await sendCommands(environment, clerk, RISING, [
      command('dismissInsight', { id: ride?.id ?? '' }),
      command('dismissInsight', { id: ride?.id ?? '' }),
    ])
    const after = await update(RISING)

    expect(dismissed.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect(movedOf(after).map(({ id }) => id)).not.toContain(ride?.id)
    expect(movedOf(after)).toHaveLength(1)
    expect(after.thresholdProposals).toHaveLength(2)
  })

  it('keeps the Threshold when answered, and stops offering it and its Insight, raised once', async () => {
    const before = await update(RISING)
    const thresholdsBefore = before.thresholds
    const ride = await proposalFor('cycling')
    const run = await proposalFor('running')
    expect(movedOf(await update(RISING)).map(({ id }) => id)).toEqual(
      movedOf(before).map(({ id }) => id)
    )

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
    expect(movedOf(answered)).toEqual([])
    expect(answered.thresholds).toEqual(thresholdsBefore)
    // The faster pace approved is a Win that notifies, and the power declined is none.
    const wins = (page: UpdatePage) =>
      (page.insights ?? []).filter(({ kind }) => kind === 'threshold-up')
    expect(wins(answered)).toEqual([
      expect.objectContaining({
        reason: expect.objectContaining({ code: 'threshold-raised' }),
        win: true,
        notifies: true,
      }),
    ])
    expect(wins(answered)[0]?.reason.params.sport).toBe('running')
    expect(wins(await update(RISING))).toEqual(wins(answered))
    expect(
      (await answer('approveThresholdProposal', ride?.id ?? ''))?.status
    ).toBe('refused')
  })
})
