import { type CoachEvent, CoachTool } from '@repo/contracts'

import type { coachTurns } from '@/db/schema'

export type TurnRow = typeof coachTurns.$inferSelect

/** A turn after one more event of its stream; `answering` changes nothing, since the phone asks again. */
export const turnAfter = (turn: TurnRow, event: CoachEvent): TurnRow => {
  if (event.type === 'text')
    return { ...turn, answer: turn.answer + event.text }
  if (event.type === 'tool')
    return { ...turn, tools: [...turn.tools, event.name] }
  if (event.type === 'proposal')
    return turn.proposalIds.includes(event.proposalId)
      ? turn
      : { ...turn, proposalIds: [...turn.proposalIds, event.proposalId] }
  if (event.type === 'pain')
    return turn.painDrafts.some(({ id }) => id === event.draft.id)
      ? turn
      : { ...turn, painDrafts: [...turn.painDrafts, event.draft] }
  if (event.type === 'timeOff')
    return turn.timeOffDrafts.some(({ id }) => id === event.draft.id)
      ? turn
      : { ...turn, timeOffDrafts: [...turn.timeOffDrafts, event.draft] }
  // An answer holds one card, so a later one replaces it.
  if (event.type === 'card') return { ...turn, card: event.card }
  if (event.type === 'done' && event.outcome !== 'answering')
    return {
      ...turn,
      outcome: event.outcome,
      resumesOn: event.resumesOn ?? null,
    }
  return turn
}

/**
 * A turn as the screens show it: one left unanswered that this app is no
 * longer sending, such as after it closed part-way, has dropped, and one the
 * model declined or the Athlete stopped shows nothing it had written or shown
 * before it did.
 */
export const shownTurn = (
  turn: TurnRow,
  inFlight: ReadonlySet<string>
): TurnRow => {
  if (turn.outcome === 'declined' || turn.outcome === 'stopped')
    return { ...turn, answer: '', card: null }
  return turn.outcome === null && !inFlight.has(turn.id)
    ? { ...turn, outcome: 'dropped' }
    : turn
}

/**
 * Whether a turn is read from its top. One that waits for the Athlete, such
 * as a pain report to confirm, or ended without an answer shows its end,
 * where its buttons and the advice for pain are.
 */
export const readFromTop = (turn: TurnRow): boolean =>
  (turn.outcome === null || turn.outcome === 'answered') &&
  turn.painDrafts.length === 0 &&
  turn.timeOffDrafts.length === 0 &&
  turn.proposalIds.length === 0

const leftUnanswered = ({ outcome, insightId, activityId }: TurnRow) =>
  outcome !== null &&
  outcome !== 'answered' &&
  // The Athlete asked nothing in a turn the Coach took on its own.
  insightId === null &&
  activityId === null

/**
 * The turns of a Conversation, oldest first, with TrainWise's own advice for
 * pain under them: each the Athlete asked and got no answer to, however it
 * ended, and only the last of several in a row, so trying again never stacks
 * it up.
 */
export const adviceAfter = (turns: readonly TurnRow[]): ReadonlySet<string> =>
  new Set(
    turns
      .filter((turn, at) => {
        const next = turns[at + 1]
        return (
          leftUnanswered(turn) && (next === undefined || !leftUnanswered(next))
        )
      })
      .map(({ id }) => id)
  )

// A card is drawn below the answer, so showing one is no step of its own.
type NamedTool = Exclude<CoachTool, 'show_card'>

const TOOL_WORDS: Readonly<
  Record<NamedTool, { readonly now: string; readonly done: string }>
> = {
  week: { now: 'Reading your week', done: 'Read your week' },
  workout: { now: 'Reading the workout', done: 'Read the workout' },
  activities: {
    now: 'Looking at your activities',
    done: 'Looked at your activities',
  },
  condition: {
    now: 'Checking your Fitness and Fatigue',
    done: 'Checked your Fitness and Fatigue',
  },
  forecast: {
    now: 'Reading your Forecasts',
    done: 'Read your Forecasts',
  },
  waiting_proposals: {
    now: 'Checking changes waiting for you',
    done: 'Checked changes waiting for you',
  },
  workout_options: {
    now: 'Checking ways to change the workout',
    done: 'Checked ways to change the workout',
  },
  propose_workout_option: {
    now: 'Drafting a change for you to accept',
    done: 'Drafted a change for you to accept',
  },
  propose_exercise_change: {
    now: 'Drafting new exercises for you to accept',
    done: 'Drafted new exercises for you to accept',
  },
  explore_scenario: {
    now: 'Trying the what-if on a copy of your plan',
    done: 'Tried the what-if on a copy of your plan',
  },
  propose_scenario: {
    now: 'Drafting a change for you to accept',
    done: 'Drafted a change for you to accept',
  },
  report_pain: {
    now: 'Drafting a pain report',
    done: 'Drafted a pain report',
  },
  draft_time_off: {
    now: 'Drafting time off',
    done: 'Drafted time off',
  },
  hevy_exercises: {
    now: 'Searching your Hevy exercises',
    done: 'Searched your Hevy exercises',
  },
}

/** The tools this build can name, in order, with a run of the same one said once. */
const namedTools = (tools: readonly string[]): NamedTool[] =>
  tools.flatMap((name, at) => {
    const tool = CoachTool.exclude(['show_card']).safeParse(name)
    return tool.success && tools[at - 1] !== name ? [tool.data] : []
  })

export interface Step {
  readonly words: string
  /** The one the Coach is on now, while it answers. */
  readonly current: boolean
}

/** What the Coach did while it answers, each tool a line, the last one still going. */
export const stepsOf = (tools: readonly string[]): Step[] => {
  const named = namedTools(tools)
  return named.map((tool, at) =>
    at === named.length - 1
      ? { words: TOOL_WORDS[tool].now, current: true }
      : { words: TOOL_WORDS[tool].done, current: false }
  )
}

/** What the Coach did, once it has answered, as one line, such as "Read your week · Read the workout". */
export const toolsInBrief = (tools: readonly string[]): string | undefined => {
  const named = namedTools(tools)
  return named.length === 0
    ? undefined
    : named.map((tool) => TOOL_WORDS[tool].done).join(' · ')
}

/** The day the Coach answers again after a turn over this month's limit, YYYY-MM-DD: the first of the next month in UTC, as TrainWise counts it. */
export const resumesOnOf = (
  turn: Pick<TurnRow, 'askedAt' | 'resumesOn'>
): string =>
  turn.resumesOn ??
  new Date(
    Date.UTC(turn.askedAt.getUTCFullYear(), turn.askedAt.getUTCMonth() + 1, 1)
  )
    .toISOString()
    .slice(0, 10)

/**
 * The day the Coach answers again, YYYY-MM-DD, while the Athlete's newest
 * answer said this month's limit was reached, or undefined when it may answer
 * on `today`, YYYY-MM-DD, or once the limit was raised after that answer,
 * at `raisedAt`. TrainWise resets the limit at midnight in UTC, so
 * near midnight the phone may be an hour early or late; asking then is only
 * told the day again.
 */
export const pausedUntil = (
  newest: Pick<TurnRow, 'outcome' | 'askedAt' | 'resumesOn'> | undefined,
  today: string,
  raisedAt: Date | null
): string | undefined => {
  if (newest?.outcome !== 'over cap') return undefined
  if (raisedAt !== null && newest.askedAt < raisedAt) return undefined
  const resumes = resumesOnOf(newest)
  return today < resumes ? resumes : undefined
}

export interface ConversationSummary {
  readonly conversationId: string
  /** Its first message. */
  readonly title: string
  /** When its last message was sent. */
  readonly lastAskedAt: Date
  readonly messages: number
  readonly pinned: boolean
}

/** What the Athlete did to a Conversation, as the phone keeps it. */
export interface ConversationState {
  readonly id: string
  readonly pinnedAt: Date | null
  readonly archivedAt: Date | null
}

export interface ConversationLists {
  /** Pinned ones first, the last pinned on top, then the rest, newest first. */
  readonly earlier: readonly ConversationSummary[]
  /** Newest first. */
  readonly archived: readonly ConversationSummary[]
}

/**
 * Each Conversation, named by its first message, in the Coach tab's lists:
 * an archived one stays archived only while no message is newer than when
 * it was archived, so asking again brings it back.
 */
export const conversationsOf = (
  turns: readonly Pick<TurnRow, 'conversationId' | 'question' | 'askedAt'>[],
  states: readonly ConversationState[] = []
): ConversationLists => {
  const stateOf = new Map(states.map((state) => [state.id, state]))
  const byId = new Map<string, ConversationSummary>()
  // Hermes has no toSorted, so copies are sorted in place.
  const oldestFirst = [...turns]
  oldestFirst.sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime())
  for (const turn of oldestFirst) {
    const seen = byId.get(turn.conversationId)
    byId.set(turn.conversationId, {
      conversationId: turn.conversationId,
      title: seen?.title ?? turn.question,
      lastAskedAt: turn.askedAt,
      messages: (seen?.messages ?? 0) + 1,
      pinned: stateOf.get(turn.conversationId)?.pinnedAt != null,
    })
  }
  const newestFirst = [...byId.values()]
  newestFirst.sort((a, b) => b.lastAskedAt.getTime() - a.lastAskedAt.getTime())
  const isArchived = ({ conversationId, lastAskedAt }: ConversationSummary) => {
    const archivedAt = stateOf.get(conversationId)?.archivedAt
    return archivedAt != null && lastAskedAt <= archivedAt
  }
  const pinnedAt = (summary: ConversationSummary) =>
    stateOf.get(summary.conversationId)?.pinnedAt?.getTime() ?? 0
  const pinned = newestFirst.filter(
    (summary) => summary.pinned && !isArchived(summary)
  )
  pinned.sort((a, b) => pinnedAt(b) - pinnedAt(a))
  return {
    earlier: [
      ...pinned,
      ...newestFirst.filter(
        (summary) => !summary.pinned && !isArchived(summary)
      ),
    ],
    archived: newestFirst
      .filter(isArchived)
      .map((summary) => ({ ...summary, pinned: false })),
  }
}
