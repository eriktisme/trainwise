import type Anthropic from '@anthropic-ai/sdk'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta'
import type { CoachEvent, CoachOutcome } from '@repo/contracts'

import type { KeptTurn } from '../domain/history'

/** One tool the Coach called in a turn, with what it was given and what it answered. */
export interface ToolCall {
  readonly name: string
  readonly input: unknown
  readonly result: unknown
}

/** One message from the Athlete and how the Coach answered it. */
export interface Turn {
  readonly id: string
  readonly conversationId: string
  readonly question: string
  /** The answer as the Athlete saw it stream, every part of it. */
  readonly answer: string
  /** Null while it is being answered. */
  readonly outcome: CoachOutcome | null
  readonly askedAt: Date
  /** When a request last began answering it. */
  readonly startedAt: Date
}

/** What a finished turn leaves behind. */
export interface Answered {
  readonly answer: string
  readonly outcome: CoachOutcome
  /** What the turn adds to the Conversation, sent back unchanged with every later turn. */
  readonly messages: readonly BetaMessageParam[]
  readonly toolCalls: readonly ToolCall[]
}

/**
 * The Athlete's turns with the Coach. Each method runs in a short
 * transaction of its own, so no transaction waits on the model.
 */
export interface CoachTurns {
  readonly find: (id: string) => Promise<Turn | null>
  /** The Conversation's settled turns in the order they settled, each with its messages byte for byte as they were kept. */
  readonly history: (conversationId: string) => Promise<KeptTurn[]>
  /** What the Athlete's turns have spent since `from`, in millionths of a dollar, each call still held counted at its most. */
  readonly spentSince: (from: Date) => Promise<number>
  /**
   * Keeps a turn being answered from `startedAt`, or takes over one still
   * unanswered that a request began before `staleBefore`, counting what that
   * request still held as spent; false when another holds it.
   */
  readonly start: (
    turn: Pick<Turn, 'id' | 'conversationId' | 'question' | 'startedAt'> & {
      /** The Insight TrainWise asked the Coach to prepare a Proposal for; none for the Athlete's own message. */
      readonly insightId?: string
      /** The Activity TrainWise asked the Coach to write a Workout Review of; none for the Athlete's own message. */
      readonly activityId?: string
    },
    staleBefore: Date
  ) => Promise<boolean>
  /** Holds the most the turn's running call may cost, in place of what it held before; its calls run one at a time. */
  readonly hold: (id: string, micros: number) => Promise<void>
  /** Adds what the turn's call cost, and releases what was held for it, in one write, so the two never count together. */
  readonly spend: (id: string, micros: number) => Promise<void>
  /** Settles the turn, unless another request has taken it over since `startedAt`, which then settles it instead. */
  readonly finish: (
    run: Pick<Turn, 'id' | 'startedAt'>,
    answered: Answered
  ) => Promise<void>
}

/** What one turn used, in counts and settings only, so it can be logged: never a message, a tool's input or what it returned. */
export interface TurnUse {
  readonly outcome: CoachOutcome
  /** Calls to the model, a call that broke off part-way included. */
  readonly calls: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  /** What the turn cost, in millionths of a dollar. */
  readonly micros: number
  /** The highest effort the turn's calls were sent at. */
  readonly effort: 'low' | 'high'
  /** From the turn's start to its settling, on the runtime's clock. */
  readonly ms: number
}

export interface CoachPorts {
  readonly turns: CoachTurns
  /** The Anthropic client, pointed at Cloudflare AI Gateway when deployed. */
  readonly claude: Anthropic
  /** The Coach's tools, bound to the Athlete; `drafted` hears of each Proposal and Pain Report one drafts. */
  readonly tools: (drafted: (event: CoachDrafted) => void) => BetaRunnableTool[]
  /** The Athlete's today, as YYYY-MM-DD. */
  readonly today: () => Promise<string>
  readonly now: () => Date
  /** Tells TrainWise the Athlete has spent 80% of their Spend Cap. */
  readonly nearCap: () => void
  /** Tells TrainWise the model gave a tool an input it cannot take, by the paths of what was wrong, never the values. */
  readonly rejected: (tool: string, paths: readonly string[]) => void
  /** Tells TrainWise what a turn it ran used, once it settles. */
  readonly used: (use: TurnUse) => void
  /** Tells TrainWise a turn failed on its side or the model's. */
  readonly failed: (error: unknown) => void
}

export type Emit = (event: CoachEvent) => void

/** What a tool drafted for the Athlete to answer, told to the phone as it streams. */
export type CoachDrafted = Extract<CoachEvent, { type: 'proposal' | 'pain' }>
