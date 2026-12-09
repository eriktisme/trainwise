import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  currentSeasonPlanOf,
  draftProposal,
  draftSeasonPlan,
  keyedWorkoutsOf,
  workoutIdOf,
} from '@/domain/contexts/planning'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  currentVersionOf,
  halfMarathon,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

/**
 * Gives the Athlete an approved Season Plan and drafts a Proposal against it
 * that moves its first easy Workout off a Sunday a day later, as the slices
 * that adapt the plan will; answers the Proposal's ID and what moves.
 */
const withProposal = (userId: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
    const current = await currentSeasonPlanOf(athlete)
    if (current === null) throw new Error('No Season Plan was approved.')
    const easy = keyedWorkoutsOf(current.plan).find(
      ({ workout }) =>
        workout.kind === 'easy' && new Date(workout.date).getUTCDay() !== 0
    )
    if (easy === undefined) throw new Error('The plan has no easy Workout.')
    const date = new Date(Date.parse(easy.workout.date) + 86_400_000)
      .toISOString()
      .slice(0, 10)
    const id = uuidv7()
    const drafted = await draftProposal(athlete, {
      id,
      changes: [{ before: easy.key, after: { ...easy.workout, date } }],
      reasons: [],
    })
    if (drafted.status !== 'drafted') throw new Error(drafted.status)
    return {
      id,
      before: workoutIdOf(athlete.athleteId, easy.key),
      after: workoutIdOf(athlete.athleteId, `${date}/0`),
      athleteId: athlete.athleteId,
    }
  })

const send = (
  userId: string,
  name: 'approveProposal' | 'declineProposal',
  id: string
) => sendCommands(environment, clerk, userId, [command(name, { id })])

const proposalsInUpdate = async (userId: string) => {
  const response = await fetch(`${environment.services.api?.url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  return UpdatePage.parse(await response.json()).proposals ?? []
}

describe('a Proposal', () => {
  it('reaches the phone, and approved, becomes the next Version with its Workout moved and asks for the watch', async () => {
    const proposal = await withProposal('user_approves_proposal')

    const offered = await proposalsInUpdate('user_approves_proposal')
    const [answer] = await send(
      'user_approves_proposal',
      'approveProposal',
      proposal.id
    )
    const [made] = await asOwner(
      ownerUrl,
      'select v.id, v.plan from planning.season_plan_versions v join planning.proposal_answers a on a.version_id = v.id where a.proposal_id = $1',
      [proposal.id]
    )
    const ids = keyedWorkoutsOf(made?.plan).map(({ key }) =>
      workoutIdOf(proposal.athleteId, key)
    )
    const messages = await asOwner(
      ownerUrl,
      `select type from outbox.messages where athlete_id = $1 and type = 'deliver workouts'`,
      [proposal.athleteId]
    )

    expect(offered).toMatchObject([
      {
        id: proposal.id,
        changes: [{ before: proposal.before, after: { id: proposal.after } }],
      },
    ])
    expect(answer?.status).toBe('accepted')
    expect(await currentVersionOf(ownerUrl, 'user_approves_proposal')).toBe(
      made?.id
    )
    expect(ids).toContain(proposal.after)
    expect(ids).not.toContain(proposal.before)
    // One for the first plan, one for the Version the Proposal made.
    expect(messages).toHaveLength(2)
    expect(await proposalsInUpdate('user_approves_proposal')).toEqual([])
  })

  it('is refused once another Version was approved after it was drafted, and the plan stays as approved', async () => {
    const proposal = await withProposal('user_stale_proposal')
    const newer = uuidv7()
    await sendCommands(environment, clerk, 'user_stale_proposal', [
      command('draftSeasonPlan', { id: newer, startsOn: today() }),
      command('approveSeasonPlan', { id: newer }),
    ])

    const [answer] = await send(
      'user_stale_proposal',
      'approveProposal',
      proposal.id
    )

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'proposal moved on',
    })
    expect(await currentVersionOf(ownerUrl, 'user_stale_proposal')).toBe(newer)
  })

  it('is not found by another Athlete, who can neither read nor approve it', async () => {
    const proposal = await withProposal('user_proposal_owner')

    const [answer] = await send(
      'user_proposal_thief',
      'approveProposal',
      proposal.id
    )

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'proposal not found',
    })
    expect(await proposalsInUpdate('user_proposal_thief')).toEqual([])
    expect(await proposalsInUpdate('user_proposal_owner')).toHaveLength(1)
  })
})
