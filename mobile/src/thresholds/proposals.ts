import type { FirstThresholdProposal, ThresholdProposal } from '@repo/contracts'
import { eq, inArray, notInArray } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

export type ThresholdProposalRow = typeof schema.thresholdProposals.$inferSelect

export type ThresholdReminderRow = typeof schema.thresholdReminders.$inferSelect

const toRow = (
  proposal: ThresholdProposal | FirstThresholdProposal
): ThresholdProposalRow => ({
  id: proposal.id,
  sport: proposal.sport,
  measure: proposal.measure,
  current: 'current' in proposal ? proposal.current : null,
  proposed: proposal.proposed,
  confidence: proposal.confidence,
  evidence: proposal.evidence,
  zones: proposal.zones,
  workoutIds: proposal.workoutIds,
  provider: proposal.provider,
  answer: null,
})

/** Replaces both copies with the last Update page's Threshold Proposals, since it carries every one still waiting. */
export const replaceThresholdProposals = (
  tx: PhoneDatabase,
  proposals: readonly (ThresholdProposal | FirstThresholdProposal)[]
): void => {
  // An approval TrainWise refused leaves nothing to set at the Provider.
  tx.delete(schema.thresholdReminders)
    .where(inArray(schema.thresholdReminders.commandId, refusedIds(tx)))
    .run()
  for (const table of [
    schema.confirmedThresholdProposals,
    schema.thresholdProposals,
  ]) {
    clearTable(tx, table)
    for (const proposal of proposals)
      tx.insert(table).values(toRow(proposal)).run()
  }
}

const waiting = (tx: PhoneDatabase, id: string) => {
  const row = tx
    .select()
    .from(schema.thresholdProposals)
    .where(eq(schema.thresholdProposals.id, id))
    .get()
  return row?.answer === null ? row : undefined
}

const answer = (
  tx: PhoneDatabase,
  id: string,
  given: 'approved' | 'declined'
) => {
  if (waiting(tx, id) === undefined) return
  tx.update(schema.thresholdProposals)
    .set({ answer: given })
    .where(eq(schema.thresholdProposals.id, id))
    .run()
}

/** Marks a Threshold Proposal approved on the phone; the Threshold itself changes only at the Provider. */
export const applyApproveThresholdProposal: Apply<
  'approveThresholdProposal'
> = (tx, { id }) => answer(tx, id, 'approved')

/** Marks a Threshold Proposal declined on the phone; one already answered stays so, as TrainWise refuses the other answer. */
export const applyDeclineThresholdProposal: Apply<
  'declineThresholdProposal'
> = (tx, { id }) => answer(tx, id, 'declined')

const refusedIds = (db: PhoneDatabase) =>
  db
    .select({ id: schema.outbox.id })
    .from(schema.outbox)
    .where(eq(schema.outbox.status, 'refused'))
    .all()
    .map(({ id }) => id)

/**
 * Keeps an approved Threshold Proposal on the phone, so the app can remind the
 * Athlete to set it at the Provider after the Update that stops sending it.
 * `commandId` is the approval's own Command, so a refused one is forgotten.
 * A repeated approval keeps the first time.
 */
export const rememberApproval = (
  db: PhoneDatabase,
  id: string,
  commandId: string,
  now: Date
): void => {
  const row = db
    .select()
    .from(schema.thresholdProposals)
    .where(eq(schema.thresholdProposals.id, id))
    .get()
  if (row === undefined) return
  db.insert(schema.thresholdReminders)
    .values({
      proposalId: row.id,
      commandId,
      sport: row.sport,
      measure: row.measure,
      current: row.current,
      proposed: row.proposed,
      provider: row.provider,
      approvedAt: now,
    })
    .onConflictDoNothing()
    .run()
}

export const THRESHOLD_PROPOSAL_TABLES = [
  schema.thresholdProposals,
  schema.thresholdReminders,
  schema.outbox,
]

/** Every Threshold Proposal on the phone, in the order TrainWise sent them. */
export const readThresholdProposals = (
  db: PhoneDatabase
): ThresholdProposalRow[] => db.select().from(schema.thresholdProposals).all()

/** Every approval the phone still remembers and TrainWise has not refused, whether or not its reminder still shows. */
export const readThresholdReminders = (
  db: PhoneDatabase
): ThresholdReminderRow[] =>
  db
    .select()
    .from(schema.thresholdReminders)
    .where(notInArray(schema.thresholdReminders.commandId, refusedIds(db)))
    .all()
