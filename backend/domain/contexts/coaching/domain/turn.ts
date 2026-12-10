import type { CoachTurn } from '@repo/contracts'
import { z } from 'zod'

/** One tool the Coach called in a turn, as the turn keeps it. */
export interface CalledTool {
  readonly name: string
  readonly result: unknown
}

// A tool answers JSON text; only a drafted Proposal's ID is read back out of it.
const Drafted = z.object({ proposalId: z.uuid() })

const draftedBy = ({ result }: CalledTool): string[] => {
  if (typeof result !== 'string') return []
  try {
    const parsed = Drafted.safeParse(JSON.parse(result))
    return parsed.success ? [parsed.data.proposalId] : []
  } catch {
    return []
  }
}

/** A settled turn as the phone keeps it: the tools it called, in order, and each Proposal they drafted. */
export const turnForPhone = (turn: {
  readonly id: string
  readonly conversationId: string
  readonly askedAt: Date
  readonly question: string
  readonly answer: string
  readonly outcome: CoachTurn['outcome']
  readonly toolCalls: readonly CalledTool[]
}): CoachTurn => ({
  id: turn.id,
  conversationId: turn.conversationId,
  askedAt: turn.askedAt.toISOString(),
  question: turn.question,
  answer: turn.answer,
  outcome: turn.outcome,
  tools: turn.toolCalls.map(({ name }) => name),
  proposalIds: [...new Set(turn.toolCalls.flatMap(draftedBy))],
})
