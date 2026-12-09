import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { MissedWorkoutPorts } from '../app/ports'
import type { Proposal } from '../domain/proposal'
import { proposalAnswers, proposals } from './tables'

type Row = typeof proposals.$inferSelect

const toProposal = (row: Row): Proposal => ({
  id: row.id,
  draftedAgainstId: row.draftedAgainstId,
  engineVersion: row.engineVersion,
  input: row.engineInput,
  changes: row.changes,
  reasons: row.reasons,
  draftedAt: row.draftedAt,
})

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesProposals = ({
  tx,
  athleteId,
}: AthleteScope): MissedWorkoutPorts['proposals'] & {
  /** Every Proposal drafted against the Version and not yet answered, oldest first. */
  readonly waiting: (draftedAgainstId: string) => Promise<Proposal[]>
} => ({
  find: async (id) => {
    const [row] = await tx
      .select({ proposal: proposals, answer: proposalAnswers.answer })
      .from(proposals)
      .leftJoin(
        proposalAnswers,
        and(
          eq(proposalAnswers.proposalId, proposals.id),
          eq(proposalAnswers.athleteId, athleteId)
        )
      )
      .where(and(eq(proposals.athleteId, athleteId), eq(proposals.id, id)))
    return row === undefined
      ? null
      : { ...toProposal(row.proposal), answer: row.answer }
  },
  add: async (proposal) => {
    await tx.insert(proposals).values({
      id: proposal.id,
      athleteId,
      draftedAgainstId: proposal.draftedAgainstId,
      engineVersion: proposal.engineVersion,
      engineInput: proposal.input,
      changes: proposal.changes,
      reasons: proposal.reasons,
      draftedAt: sql`clock_timestamp()`,
    })
  },
  answer: async (id, answer, versionId) => {
    await tx.insert(proposalAnswers).values({
      proposalId: id,
      athleteId,
      answer,
      versionId,
      answeredAt: sql`clock_timestamp()`,
    })
  },
  draftedSince: async (day) => {
    const rows = await tx
      .select({ proposal: proposals, answer: proposalAnswers.answer })
      .from(proposals)
      .leftJoin(
        proposalAnswers,
        and(
          eq(proposalAnswers.proposalId, proposals.id),
          eq(proposalAnswers.athleteId, athleteId)
        )
      )
      .where(
        and(
          eq(proposals.athleteId, athleteId),
          gte(proposals.draftedAt, sql`${day}::date`)
        )
      )
      .orderBy(asc(proposals.draftedAt), asc(proposals.id))
    return rows.map((row) => ({
      ...toProposal(row.proposal),
      answer: row.answer,
    }))
  },
  waiting: async (draftedAgainstId) => {
    const rows = await tx
      .select({ proposal: proposals })
      .from(proposals)
      .leftJoin(
        proposalAnswers,
        and(
          eq(proposalAnswers.proposalId, proposals.id),
          eq(proposalAnswers.athleteId, athleteId)
        )
      )
      .where(
        and(
          eq(proposals.athleteId, athleteId),
          eq(proposals.draftedAgainstId, draftedAgainstId),
          isNull(proposalAnswers.proposalId)
        )
      )
      .orderBy(asc(proposals.draftedAt), asc(proposals.id))
    return rows.map(({ proposal }) => toProposal(proposal))
  },
})
