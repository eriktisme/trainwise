import {
  CoachCard,
  type CoachTurn,
  Interruption,
  ReportPain,
} from '@repo/contracts'
import { z } from 'zod'

import { PREPARED_QUESTION } from './prepare'
import {
  REVIEW_AGAIN_QUESTION,
  REVIEW_QUESTION,
  workoutReviewIdsOf,
} from './workout-review'
import { isoInstant } from '@/domain/platform/time-zone'

/** One tool the Coach called in a turn, as the turn keeps it. */
export interface CalledTool {
  readonly name: string
  readonly result: unknown
}

// A tool answers JSON text; only what it drafted is read back out of it.
const Drafted = z.object({ proposalId: z.uuid() })
const PainDrafted = z.object({ draft: ReportPain })
const TimeOffDrafted = z.object({ draft: Interruption })
const Shown = z.object({ shown: z.literal(true), card: CoachCard })

const parsed = <T>(schema: z.ZodType<T>, result: unknown): T[] => {
  if (typeof result !== 'string') return []
  try {
    const read = schema.safeParse(JSON.parse(result))
    return read.success ? [read.data] : []
  } catch {
    return []
  }
}

const draftsOf = <T extends { readonly id: string }>(
  toolCalls: readonly CalledTool[],
  tool: string,
  schema: z.ZodType<{ draft: T }>
): T[] => [
  ...new Map(
    toolCalls.flatMap(({ name, result }) =>
      name === tool
        ? parsed(schema, result).map(({ draft }) => [draft.id, draft] as const)
        : []
    )
  ).values(),
]

/** A settled turn as the phone keeps it: the tools it called, in order, each Proposal, Pain Report and time off they drafted, and the card it showed. */
export const turnForPhone = (turn: {
  readonly id: string
  readonly conversationId: string
  readonly askedAt: Date
  readonly question: string
  readonly answer: string
  readonly outcome: CoachTurn['outcome']
  readonly stoppedAt: Date | null
  readonly toolCalls: readonly CalledTool[]
  readonly insightId: string | null
  readonly activityId: string | null
}): CoachTurn => ({
  id: turn.id,
  conversationId: turn.conversationId,
  askedAt: isoInstant(turn.askedAt),
  // The message the model read for a turn TrainWise asked for stays on the server, as its thinking does.
  question:
    turn.insightId !== null
      ? PREPARED_QUESTION
      : turn.activityId === null
        ? turn.question
        : turn.id === workoutReviewIdsOf(turn.activityId).againId
          ? REVIEW_AGAIN_QUESTION
          : REVIEW_QUESTION,
  insightId: turn.insightId,
  activityId: turn.activityId,
  answer: turn.answer,
  outcome: turn.outcome,
  stopped: turn.stoppedAt !== null,
  tools: turn.toolCalls.map(({ name }) => name),
  proposalIds: [
    ...new Set(
      turn.toolCalls.flatMap(({ result }) =>
        parsed(Drafted, result).map(({ proposalId }) => proposalId)
      )
    ),
  ],
  // A draft drafted again in the turn has the same ID, and is shown once.
  painDrafts: draftsOf(turn.toolCalls, 'report_pain', PainDrafted),
  timeOffDrafts: draftsOf(turn.toolCalls, 'draft_time_off', TimeOffDrafted),
  // The last one shown, since an answer holds one card.
  card:
    turn.toolCalls
      .flatMap(({ name, result }) =>
        name === 'show_card'
          ? parsed(Shown, result).map(({ card }) => card)
          : []
      )
      .at(-1) ?? null,
})
