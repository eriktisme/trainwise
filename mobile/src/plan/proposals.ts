import type { Proposal } from '@repo/contracts'
import { asc, eq, isNull } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

export type ProposalRow = typeof schema.proposals.$inferSelect

const toRow = (proposal: Proposal): ProposalRow => ({
  id: proposal.id,
  seasonPlanId: proposal.seasonPlanId,
  draftedAt: new Date(proposal.draftedAt),
  reasons: proposal.reasons,
  changes: proposal.changes,
  exerciseLists: proposal.exerciseLists,
  steps: proposal.steps,
  targets: proposal.targets,
  workoutReasons: proposal.workoutReasons ?? null,
  answer: null,
})

/** Replaces both copies with an Update page's Proposals, since each page carries every one still waiting. */
export const replaceProposals = (
  tx: PhoneDatabase,
  proposals: readonly Proposal[]
): void => {
  for (const table of [schema.confirmedProposals, schema.proposals]) {
    clearTable(tx, table)
    for (const proposal of proposals)
      tx.insert(table).values(toRow(proposal)).run()
  }
}

const waiting = (tx: PhoneDatabase, id: string) => {
  const row = tx
    .select()
    .from(schema.proposals)
    .where(eq(schema.proposals.id, id))
    .get()
  return row?.answer === null ? row : undefined
}

const answer = (
  tx: PhoneDatabase,
  id: string,
  given: 'approved' | 'declined'
) =>
  tx
    .update(schema.proposals)
    .set({ answer: given })
    .where(eq(schema.proposals.id, id))
    .run()

/**
 * Marks a Proposal approved on the phone, by TrainWise's own rule: only one
 * drafted against the plan that is current now, and none after another
 * approved here, whose Version replaces that plan. Its changes reach the plan
 * with the Update that brings the Version approving makes.
 */
export const applyApproveProposal: Apply<'approveProposal'> = (tx, { id }) => {
  const proposal = waiting(tx, id)
  const current = tx
    .select({ id: schema.seasonPlanVersions.id })
    .from(schema.seasonPlanVersions)
    .where(eq(schema.seasonPlanVersions.approved, true))
    .get()
  // One approved before makes a new Version first, so TrainWise refuses this one as drafted against an older plan.
  const another = tx
    .select({ id: schema.proposals.id })
    .from(schema.proposals)
    .where(eq(schema.proposals.answer, 'approved'))
    .get()
  if (
    proposal !== undefined &&
    proposal.seasonPlanId === current?.id &&
    another === undefined
  )
    answer(tx, id, 'approved')
}

/** Marks a Proposal declined on the phone; one already approved stays so, as TrainWise refuses to decline it. */
export const applyDeclineProposal: Apply<'declineProposal'> = (tx, { id }) => {
  if (waiting(tx, id) !== undefined) answer(tx, id, 'declined')
}

export const PROPOSAL_TABLES = [schema.proposals]

/** Every Proposal on the phone, oldest first, with an answer given here until the Update after it. */
export const readProposals = (db: PhoneDatabase): ProposalRow[] =>
  db
    .select()
    .from(schema.proposals)
    .orderBy(asc(schema.proposals.draftedAt))
    .all()

/** The Proposals the Athlete has not answered on this phone, oldest first. */
export const readWaitingProposals = (db: PhoneDatabase): ProposalRow[] =>
  db
    .select()
    .from(schema.proposals)
    .where(isNull(schema.proposals.answer))
    .orderBy(asc(schema.proposals.draftedAt))
    .all()

/** The waiting Threshold Test of a Sport, which a Forecast's refresh-threshold improvement opens; undefined when none waits. */
export const waitingTestOf = (
  proposals: readonly ProposalRow[],
  sport: string
): ProposalRow | undefined =>
  proposals.find(({ reasons }) =>
    reasons.some(
      ({ code, params }) => code === 'threshold-test' && params.sport === sport
    )
  )
