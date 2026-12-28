import { ProposeScenario, type ScenarioChange } from '@repo/contracts'
import { and, eq } from 'drizzle-orm'

import type { Database } from '@/db/database'
import { outbox } from '@/db/schema'

export const PROPOSED_TABLES = [outbox]

/** Each what-if TrainWise refused to make a Proposal, as the outbox keeps it until the Athlete moves on. */
export const readRefusedScenarios = (db: Database) =>
  db
    .select({ id: outbox.id, payload: outbox.payload, reason: outbox.reason })
    .from(outbox)
    .where(
      and(eq(outbox.name, 'proposeScenario'), eq(outbox.status, 'refused'))
    )
    .all()

/** Why TrainWise made no Proposal of a what-if. */
export type WhyNotProposed = 'too large' | 'no access' | 'plan changed'

const NO_ACCESS: readonly string[] = [
  'subscription ended',
  'free time ended',
  'no subscription',
]

const whyOf = (reason: string | null): WhyNotProposed =>
  reason === 'scenario too large'
    ? 'too large'
    : reason !== null && NO_ACCESS.includes(reason)
      ? 'no access'
      : 'plan changed'

/** The refused what-if that was to draft Proposal `proposalId`, or undefined when none was refused. */
export const refusedScenarioFor = (
  rows: readonly {
    readonly id: string
    readonly payload: unknown
    readonly reason: string | null
  }[],
  proposalId: string
):
  | {
      readonly outboxId: string
      readonly change: ScenarioChange
      readonly why: WhyNotProposed
    }
  | undefined => {
  for (const row of rows) {
    const payload = ProposeScenario.safeParse(row.payload)
    if (payload.success && payload.data.id === proposalId)
      return {
        outboxId: row.id,
        change: payload.data.change,
        why: whyOf(row.reason),
      }
  }
  return undefined
}
