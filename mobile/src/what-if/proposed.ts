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
      readonly tooLarge: boolean
    }
  | undefined => {
  for (const row of rows) {
    const payload = ProposeScenario.safeParse(row.payload)
    if (payload.success && payload.data.id === proposalId)
      return {
        outboxId: row.id,
        change: payload.data.change,
        tooLarge: row.reason === 'scenario too large',
      }
  }
  return undefined
}
