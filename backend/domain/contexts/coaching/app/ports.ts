import type Anthropic from '@anthropic-ai/sdk'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta'
import type { CoachEvent, CoachOutcome } from '@repo/contracts'

import type { KeptTurn } from '../domain/history'
import type { Spend } from '../domain/spend'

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
  /** What the Athlete's turns have spent since the month began, each call still held counted at its most, against their Spend Cap of that month. */
  readonly spendSince: (monthStart: Date) => Promise<Spend>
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
  /** Holds the most the turn's running call may cost, in place of what it held before; its calls run one at a time. False, holding nothing, once the Athlete stopped the turn. */
  readonly hold: (id: string, micros: number) => Promise<boolean>
  /** Marks a message of the Athlete's own still being answered as stopped; false when there is none. */
  readonly stop: (id: string) => Promise<boolean>
  /** Adds what the turn's call cost, and releases what was held for it, in one write, so the two never count together. */
  readonly spend: (id: string, micros: number) => Promise<void>
  /** A turn still being answered, with what it has added so far; null once it settled, or when there is none. */
  readonly progress: (id: string) => Promise<Progress | null>
  /** Keeps what a turn answered over many requests, such as one in batches, has added so far, while it is unsettled. */
  readonly keep: (
    id: string,
    messages: readonly BetaMessageParam[],
    toolCalls: readonly ToolCall[]
  ) => Promise<void>
  /** Keeps a batched call's reply and adds what it cost, releasing its hold, in one write, so a step run again never counts it twice. */
  readonly reply: (
    id: string,
    messages: readonly BetaMessageParam[],
    micros: number
  ) => Promise<void>
  /**
   * Settles the turn, unless another request has taken it over since
   * `startedAt`, which then settles it instead. False, settling nothing, when
   * it was answered but the Athlete had stopped it.
   */
  readonly finish: (
    run: Pick<Turn, 'id' | 'startedAt'>,
    answered: Answered
  ) => Promise<boolean>
}

/** A turn still being answered, and what it has added to the Conversation so far. */
export interface Progress {
  readonly question: string
  readonly startedAt: Date
  readonly messages: readonly BetaMessageParam[]
  readonly toolCalls: readonly ToolCall[]
}

/** One try at one call of a turn, sent as a Message Batch of its own. */
export interface BatchSend {
  readonly turnId: string
  /** Counted from 1, as is `attempt`. */
  readonly call: number
  readonly attempt: number
}

/** A send as recorded: before it is sent, and so with no ID until Anthropic answers with one. */
export interface SentBatch extends BatchSend {
  readonly id: string | null
  readonly sentAt: Date
}

/** The Message Batches the Coach sends for the Athlete's turns and has not deleted at Anthropic yet. */
export interface CoachBatches {
  readonly sent: (send: BatchSend) => Promise<SentBatch | undefined>
  /** Records a send before it is made; one recorded already with no batch is sent again, from now. */
  readonly sending: (send: BatchSend) => Promise<void>
  /** Records the batch Anthropic made for a send; false once the send is no longer recorded. */
  readonly keep: (send: BatchSend, id: string) => Promise<boolean>
  /** Forgets a send once its batch is deleted at Anthropic, or once it is known never to have reached it. */
  readonly forget: (send: BatchSend) => Promise<void>
  /** Forgets a send whose answer was lost, keeping only its custom ID and when it was sent, for the hourly sweep. */
  readonly lose: (sent: SentBatch, customId: string) => Promise<void>
  /** Every send not forgotten yet, of a turn or of the Athlete. */
  readonly of: (turnId?: string) => Promise<SentBatch[]>
}

/** A send whose answer was lost, as the hourly sweep finds it, across Athletes. */
export interface LostSend {
  readonly customId: string
  readonly sentAt: Date
}

/** The sends whose answer was lost, none of them an Athlete's any more. */
export interface LostSends {
  readonly all: () => Promise<LostSend[]>
  readonly drop: (customIds: readonly string[]) => Promise<void>
}

/** What one turn used, in counts and settings only, so it can be logged: never a message, a tool's input or what it returned. */
export interface TurnUse {
  readonly outcome: CoachOutcome | 'stopped'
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
  readonly batches: CoachBatches
  /** The Anthropic client, pointed at Cloudflare AI Gateway when deployed. */
  readonly claude: Anthropic
  /** The Coach's tools, bound to the Athlete; `drafted` hears of each Proposal, Pain Report and card one makes, and `seen` gives the turn's tool calls so far, which a card is built from. */
  readonly tools: (
    drafted: (event: CoachDrafted) => void,
    seen?: () => readonly ToolCall[]
  ) => BetaRunnableTool[]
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

/** What a tool drafted for the Athlete to answer, or a card it showed, told to the phone as it streams. */
export type CoachDrafted = Extract<
  CoachEvent,
  { type: 'proposal' | 'pain' | 'timeOff' | 'card' }
>
