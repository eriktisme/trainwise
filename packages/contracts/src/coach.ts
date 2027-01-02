import { z } from 'zod'

import { CoachCard } from './coach-cards'
import { Interruption } from './interruptions'
import { ReportPain } from './pain'

/** The most a message to the Coach may hold, so one message never fills its context. */
export const COACH_MESSAGE_LIMIT = 4000

/**
 * What `POST /v1/coach/messages` takes: one message from the Athlete in a
 * conversation with the Coach. Sending the same message again never asks the
 * model twice: an answered one comes back as it was stored.
 */
export const AskCoach = z.object({
  /** The message's ID, a UUIDv7 made on the phone. */
  id: z.uuid(),
  /** The conversation it belongs to, a UUIDv7 made on the phone with its first message. */
  conversationId: z.uuid(),
  text: z.string().trim().min(1).max(COACH_MESSAGE_LIMIT),
})

export type AskCoach = z.infer<typeof AskCoach>

/** The tools the Coach may call, which the app may name while it works. */
export const CoachTool = z.enum([
  'week',
  'workout',
  'activities',
  'condition',
  'forecast',
  'waiting_proposals',
  'workout_options',
  'propose_workout_option',
  'propose_exercise_change',
  'explore_scenario',
  'propose_scenario',
  'report_pain',
  'draft_time_off',
  'hevy_exercises',
  'show_card',
])

export type CoachTool = z.infer<typeof CoachTool>

/**
 * How a turn ended: `answered`, `over cap` when this month's AI spend is
 * used up, so the model was not called, `declined` when the model would not
 * answer, and `failed` for a fault on TrainWise's side or the model's.
 */
export const CoachOutcome = z.enum([
  'answered',
  'over cap',
  'declined',
  'failed',
])

export type CoachOutcome = z.infer<typeof CoachOutcome>

/** How a stream ends: a turn's outcome, or `answering` when an earlier request is still answering the same message, so the app sends it again shortly. */
export const CoachEnding = z.enum([...CoachOutcome.options, 'answering'])

export type CoachEnding = z.infer<typeof CoachEnding>

/**
 * One event of the answer's stream, each the `data` of a server-sent event:
 * `working` at once, `text` with the answer once written, `tool` while the Coach
 * reads or drafts, `proposal` once it drafted one, which the next Update
 * brings, `pain` once it drafted a Pain Report for the Athlete to confirm,
 * `timeOff` once it drafted time off for the Athlete to add,
 * `card` once it chose to show the Athlete's data beside its words, which
 * replaces an earlier card of the turn, and last `done`.
 */
export const CoachEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('working') }),
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('tool'), name: CoachTool }),
  z.object({ type: z.literal('proposal'), proposalId: z.uuid() }),
  z.object({ type: z.literal('pain'), draft: ReportPain }),
  z.object({ type: z.literal('timeOff'), draft: Interruption }),
  z.object({ type: z.literal('card'), card: CoachCard }),
  z.object({
    type: z.literal('done'),
    outcome: CoachEnding,
    /** For `over cap`, the first day the Coach answers again, as YYYY-MM-DD in UTC. */
    resumesOn: z.iso.date().optional(),
  }),
])

export type CoachEvent = z.infer<typeof CoachEvent>

/**
 * One message to the Coach and its answer once settled, as an Update carries
 * it, so a Conversation opens on any phone with no signal: the tools it used,
 * in order, the Proposals it drafted, which Updates bring as any other, and
 * the Pain Reports it drafted, which are kept only once the Athlete sends
 * one as `reportPain` with the same ID, and the time off it drafted, kept
 * only once the Athlete sends it as `addInterruption` with the same ID.
 * Tools are open text, so a later tool never stops an older phone's Update;
 * the phone leaves out one that is not a `CoachTool`.
 */
export const CoachTurn = z.object({
  /** The message's ID, made on the phone. */
  id: z.uuid(),
  conversationId: z.uuid(),
  askedAt: z.iso.datetime(),
  question: z.string(),
  /** The answer as it was sent, empty when the Coach did not answer. */
  answer: z.string(),
  outcome: CoachOutcome,
  /** Whether the Athlete stopped it, which its outcome calls `failed`, since an older phone would refuse an Update with an outcome it does not know. */
  stopped: z.boolean().default(false),
  tools: z.array(z.string()),
  proposalIds: z.array(z.uuid()),
  // Defaulted, so a phone reads an Update from an API that came before drafts.
  painDrafts: z.array(ReportPain).default([]),
  // Defaulted, so a phone reads an Update from an API that came before them.
  timeOffDrafts: z.array(Interruption).default([]),
  /** The card the Coach showed beside its words, as it was then; null for none, and defaulted for an API that came before cards. */
  card: CoachCard.nullable().default(null),
  /**
   * The Insight TrainWise asked the Coach to prepare a Proposal for, unasked,
   * whose question is then TrainWise's words, not the Athlete's; null for the
   * Athlete's own message, and defaulted for an API that came before.
   */
  insightId: z.uuid().nullable().default(null),
  /**
   * The Activity TrainWise asked the Coach to write a Workout Review of,
   * unasked: the review, and a later turn adding to it once after a rating
   * changed what it says, in that order in their own Conversation. Its
   * question is then TrainWise's words; null for any other turn, and
   * defaulted for an API that came before.
   */
  activityId: z.uuid().nullable().default(null),
})

export type CoachTurn = z.infer<typeof CoachTurn>

/** What `POST /v1/coach/messages/:id/stop` answers: whether the message was still being answered, and so stops. */
export const CoachStopped = z.object({ stopped: z.boolean() })

/** The most settled turns one Update page carries. */
export const COACH_TURNS_PER_PAGE = 50
