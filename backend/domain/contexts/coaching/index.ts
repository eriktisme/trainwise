import Anthropic, { APIError } from '@anthropic-ai/sdk'
import { type CoachEnding, errorIdentity } from '@repo/contracts'
import { and, eq } from 'drizzle-orm'

import {
  agreedToCoach,
  coachSettingsOf,
  timeZoneOf,
  whyNoAccess,
} from '@/domain/contexts/athletes'
import {
  goalEventsOf,
  type GoalEventForecast,
  racesOf,
  keyedWorkoutsOf,
  type ThresholdProposal,
  thresholdsApprovedSince,
  todayOf,
  workoutIdOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  activityBestsBetween,
  missedWorkoutsOf,
  trainingLoadsBetween,
  whyActivityStandsOut,
  workoutsCompletedBetween,
  workoutsDoneBetween,
} from '@/domain/contexts/training'
import { ACCEPTED, type CommandHandlers } from '@/domain/contexts/sync'
import { judgementsBetween } from '@/domain/contexts/wellness'
import type { AthleteScope, JobsConnection } from '@/domain/db/connection'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'
import {
  BESTS_DAYS,
  CONDITION_DAYS,
  DONE_DAYS,
  MISSED_DAYS,
  RACES_DAYS,
  READINESS_DAYS,
  type SeasonPlan,
  WIN_DAYS,
} from '@/domain/engine'
import { messageIdFor, recordMessage } from '@/domain/outbox'
import type { LaunchSettings } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { dayIn, recordedZone, todayFor } from '@/domain/platform/time-zone'

import { askCoach as ask, type Asked, startsAnew } from './app/ask-coach'
import {
  abandonBatched,
  answerBatched,
  batchEnded,
  ClaudeRefused,
  collectBatched,
  deleteBatches,
  draftedProposalOf,
  openBatched,
  sendBatched,
  sweepLostSends,
} from './app/batched-turn'
import { noticeInsightsToday } from './app/insights'
import type { CoachPorts, Emit } from './app/ports'
import {
  changeConversation,
  eraseMessages,
} from './adapters/conversations-postgres'
import {
  dismissInsight,
  insightOf,
  postgresInsights,
  suggestPrepared,
} from './adapters/insights-postgres'
import {
  type AsAthlete,
  postgresCoachBatches,
  postgresCoachTurns,
  postgresLostSends,
} from './adapters/postgres'
import {
  forecastsForInsights,
  type InsightChange,
  insightIdOf,
  moreAvailabilityOffered,
  thresholdTestsOffered,
} from './domain/insight'
import { preparedIdsOf, preparesFor, preparePrompt } from './domain/prepare'
import {
  reviewAgainPrompt,
  workoutReviewIdsOf,
  workoutReviewPrompt,
} from './domain/workout-review'
import {
  batches,
  conversations,
  insights,
  spendCapRaises,
  turns,
  workoutReviews,
} from './adapters/tables'
import { markWorkoutReview } from './adapters/workout-reviews-postgres'
import { withClearingFallback } from './adapters/clearing'
import { coachTools } from './adapters/tools'

export { ClearingRefused } from './adapters/clearing'
export { raiseSpendCap } from './adapters/spend-cap-postgres'
export { conversationsOf } from './adapters/conversations-postgres'
export { workoutReviewsOf } from './adapters/workout-reviews-postgres'
export type { AsAthlete } from './adapters/postgres'
export { ToolFailed } from './app/ask-coach'
export {
  AthleteGone,
  BatchesLeft,
  type CallUse,
  ClaudeRefused,
  type Collected,
} from './app/batched-turn'
export type { CoachPorts, Emit } from './app/ports'
export { SPEND_CAP, SpendNearCap } from './domain/spend'
export { type Insight, type Suggestion, toneOf } from './domain/insight'
export { insightsOf, raceRecapsOf, smallerWinsOfWeek } from './queries/insights'
export {
  type MonthSpend,
  monthSpendOf,
  spendCapRaisedAt,
  type TurnCost,
  turnCostsOf,
} from './queries/spend'
export {
  coachTurnsSettledAfter,
  type SettledPosition,
  type SettledTurns,
} from './queries/turns'

/** Where the Coach reaches Claude: Cloudflare AI Gateway's Anthropic endpoint deployed, a fake one locally. */
export interface ClaudeSettings {
  /** Such as `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/anthropic`. */
  readonly url: string
  /** The gateway's token; the gateway adds the Anthropic key it stores itself. */
  readonly gatewayToken: string
}

/**
 * A client that sends no Anthropic key of its own, so the gateway's stored
 * one is the only one used; tests pass the fake's `fetch`. A call the API
 * refuses for its clearing of old tool answers is sent again without it,
 * and `clearingRefused` hears of it.
 */
export const claudeClient = (
  { url, gatewayToken }: ClaudeSettings,
  fetch: typeof globalThis.fetch = (input, init) =>
    globalThis.fetch(input, init),
  clearingRefused: () => void = () => {}
) =>
  new Anthropic({
    fetch: withClearingFallback(fetch, clearingRefused),
    apiKey: null,
    authToken: null,
    baseURL: url,
    defaultHeaders: {
      'cf-aig-authorization': `Bearer ${gatewayToken}`,
      authorization: null,
    },
  })

type CoachServices = Pick<
  CoachPorts,
  'claude' | 'nearCap' | 'rejected' | 'used' | 'failed'
>

/** What a turn the Coach takes on its own needs too: when access starts to matter, which it checks itself. */
type OwnTurnServices = CoachServices & { readonly launch: LaunchSettings }

// The Coach's ports for one message, with the tools `uses` keeps; one moment for the whole turn, so its note and every tool count the same today.
const coachPortsOf = (
  asAthlete: AsAthlete,
  services: CoachServices,
  messageId: string,
  now: Date,
  uses: (tool: string) => boolean = () => true
): CoachPorts => ({
  ...services,
  turns: postgresCoachTurns(asAthlete),
  batches: postgresCoachBatches(asAthlete),
  tools: (drafted, seen) =>
    coachTools(asAthlete, drafted, now, messageId, seen).filter(({ name }) =>
      uses(name)
    ),
  today: () =>
    asAthlete(async (athlete) => todayFor(now, await timeZoneOf(athlete))),
  now: () => now,
})

/**
 * Answers one message from the signed-in Athlete, as `asAthlete` binds them,
 * sending the answer through `emit`, as askCoach in app/ask-coach.ts
 * describes. Every database read and write, the tools' included, is a short
 * transaction of its own through `asAthlete`, so none waits on the model.
 */
export const askCoach = (
  asAthlete: AsAthlete,
  services: CoachServices,
  message: Asked,
  emit: Emit,
  now: Date = new Date()
): Promise<CoachEnding | 'stopped'> =>
  ask(coachPortsOf(asAthlete, services, message.id, now), message, emit)

/**
 * Stops the Coach answering one of the Athlete's messages: the request
 * answering it calls the model no more and keeps it unanswered. False when
 * nothing answers it any more.
 */
export const stopCoach = (asAthlete: AsAthlete, id: string): Promise<boolean> =>
  postgresCoachTurns(asAthlete).stop(id)

/**
 * Whether sending this message calls the model: it is new, or the request
 * answering it died. Sending one already answered, or one another request is
 * still answering, only reads what is kept.
 */
export const callsTheModel = async (
  asAthlete: AsAthlete,
  messageId: string
): Promise<boolean> =>
  startsAnew(await postgresCoachTurns(asAthlete).find(messageId), new Date())

/**
 * The Commands coaching owns. Dismissing an Insight is always accepted: one
 * passed or unknown, or dismissed already, changes nothing, so the same
 * Command sent again is answered the same.
 */
export const coachingCommands = {
  dismissInsight: async (athlete, { id }) => {
    await dismissInsight(athlete, id, new Date())
    return ACCEPTED
  },
  // Each is always accepted, also for a Conversation TrainWise has no message of yet; a pinned one leaves the archive and an archived one is unpinned.
  pinConversation: async (athlete, { id }) => {
    await changeConversation(athlete, id, {
      pinnedAt: new Date(),
      archivedAt: null,
    })
    return ACCEPTED
  },
  unpinConversation: async (athlete, { id }) => {
    await changeConversation(athlete, id, { pinnedAt: null })
    return ACCEPTED
  },
  archiveConversation: async (athlete, { id }) => {
    await changeConversation(athlete, id, {
      archivedAt: new Date(),
      pinnedAt: null,
    })
    return ACCEPTED
  },
  unarchiveConversation: async (athlete, { id }) => {
    await changeConversation(athlete, id, { archivedAt: null })
    return ACCEPTED
  },
  // Each is always accepted, also for an Activity with no Workout Review yet, and keeps the first time it was done.
  readWorkoutReview: async (athlete, { activityId }) => {
    await markWorkoutReview(athlete, activityId, 'read', new Date())
    return ACCEPTED
  },
  dismissWorkoutReview: async (athlete, { activityId }) => {
    await markWorkoutReview(athlete, activityId, 'dismissed', new Date())
    return ACCEPTED
  },
  deleteConversation: async (athlete, { id }) => {
    const now = new Date()
    const newest = await eraseMessages(athlete, id, now)
    // Never before a message it erased, whatever the clocks say, so every phone drops them all.
    await changeConversation(athlete, id, {
      deletedAt: newest !== undefined && newest > now ? newest : now,
      pinnedAt: null,
      archivedAt: null,
    })
    return ACCEPTED
  },
} satisfies CommandHandlers<AthleteScope>

/** Deletes every turn of an Athlete whose account is erased, with what each Conversation said and the tools it called, the record of the Message Batches deleteCoachBatches deleted, what they pinned, archived or deleted, every Insight, what they read or dismissed of their Workout Reviews, and each raise of their Spend Cap. */
export const coachingEraser = eraserOf(
  turns,
  batches,
  conversations,
  insights,
  workoutReviews,
  spendCapRaises
)

export const coachingCopier: Copier = [
  copied(turns, { leaveOut: ['messages', 'costMicros', 'heldMicros'] }),
  copied(conversations),
  copied(insights),
  copied(workoutReviews),
  copied(spendCapRaises),
]

const DAY_MS = 86_400_000

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// The day and Sport of each of the plan's Workouts of the last DONE_DAYS that an Activity carried out, and whether in full.
const workoutsDone = async (
  athlete: AthleteScope,
  plan: SeasonPlan | null,
  today: string
) => {
  if (plan === null) return []
  const from = addDays(today, 1 - DONE_DAYS)
  const done = await workoutsDoneBetween(athlete, from, today)
  const completed = await workoutsCompletedBetween(athlete, from, today)
  return keyedWorkoutsOf(plan).flatMap(({ key, workout }) => {
    const id = workoutIdOf(athlete.athleteId, key)
    return workout.date >= from && done.has(id) && 'sport' in workout
      ? [
          {
            day: workout.date,
            sport: workout.sport,
            completed: completed.has(id),
          },
        ]
      : []
  })
}

// Each run and ride of the last BESTS_DAYS, a day either side; none without one in the last WIN_DAYS, the only ones a new best can mark.
const bestsDone = async (
  athlete: AthleteScope,
  today: string,
  zone: string
) => {
  const until = new Date(Date.parse(`${addDays(today, 2)}T00:00:00Z`))
  const since = (days: number) =>
    new Date(Date.parse(`${addDays(today, -days - 1)}T00:00:00Z`))
  if (
    (await activityBestsBetween(athlete, since(WIN_DAYS), until)).length === 0
  )
    return []
  return (await activityBestsBetween(athlete, since(BESTS_DAYS), until)).map(
    ({ id, startedAt, ...each }) => ({
      ...each,
      activityId: id,
      startedAt: startedAt.toISOString(),
      day: dayIn(startedAt, zone),
    })
  )
}

/** What an Update already read, which an Insight may rest on or point at. */
export interface UpdateRead {
  readonly forecasts: readonly GoalEventForecast[]
  readonly proposals: readonly {
    readonly id: string
    readonly reasons: readonly {
      readonly code: string
      readonly params: Readonly<Record<string, string | number>>
    }[]
  }[]
  readonly thresholdProposals: readonly ThresholdProposal[]
  /** The Season Plan the Athlete accepted last, or null. */
  readonly plan: SeasonPlan | null
}

/**
 * Asks the Training Engine what it notices for the Athlete today and keeps
 * each Insight raised once, as coaching/README.md describes under Insights,
 * and asks for the Coach to prepare a Proposal for each new one that calls
 * for a change, unless the Athlete turned that off in Coach Settings.
 * An Update's last page calls it, after Readiness and the easier day. It
 * runs in a savepoint and only logs a failure, so it never fails the Update.
 */
export const noticeInsights = async (
  athlete: AthleteScope,
  read: UpdateRead,
  at?: Date
): Promise<readonly InsightChange[]> => {
  try {
    return await athlete.tx.transaction(async (tx) => {
      const inner = { ...athlete, tx }
      const zone = recordedZone(await timeZoneOf(inner))
      const changes = await noticeInsightsToday({
        insights: postgresInsights(inner),
        today: () => todayOf(inner, at),
        inputFor: async (today) => {
          // A day either side, since the Athlete's days need not be UTC's.
          const loads = await trainingLoadsBetween(
            inner,
            new Date(
              Date.parse(`${addDays(today, -CONDITION_DAYS - 1)}T00:00:00Z`)
            ),
            new Date(Date.parse(`${addDays(today, 2)}T00:00:00Z`))
          )
          return {
            today,
            loads: loads.map(({ startedAt, trainingLoad }) => ({
              day: dayIn(startedAt, zone),
              trainingLoad,
            })),
            readiness: await judgementsBetween(
              inner,
              addDays(today, 1 - READINESS_DAYS),
              today
            ),
            missed: (
              await missedWorkoutsOf(inner, addDays(today, -MISSED_DAYS))
            )
              .filter(({ date }) => date < today)
              .map(({ date }) => date),
            forecasts: forecastsForInsights(read.forecasts),
            thresholds: read.thresholdProposals,
            races: (
              await racesOf(inner, addDays(today, -RACES_DAYS), today)
            ).filter(({ priority }) => priority !== 'C'),
            goalEventAhead: (await goalEventsOf(inner)).some(
              ({ date }) => date >= today
            ),
            approved: (
              await thresholdsApprovedSince(
                inner,
                new Date(Date.parse(`${addDays(today, -WIN_DAYS)}T00:00:00Z`))
              )
            ).map(({ approvedAt, ...each }) => ({
              ...each,
              on: dayIn(approvedAt, zone),
            })),
            phases: read.plan?.phases ?? [],
            done: await workoutsDone(inner, read.plan, today),
            moreAvailability: moreAvailabilityOffered(read.proposals),
            thresholdTests: thresholdTestsOffered(read.proposals),
            bests: await bestsDone(inner, today, zone),
          }
        },
        waiting: async () => ({
          proposals: read.proposals,
          thresholdProposals: read.thresholdProposals,
        }),
        idOf: (kind, subject, raisedOn) =>
          insightIdOf(athlete.athleteId, kind, subject, raisedOn),
      })
      const prepares = changes.flatMap((change) => preparesFor(change) ?? [])
      if (
        prepares.length > 0 &&
        (await agreedToCoach(inner)) &&
        (await coachSettingsOf(inner)).prepareProposals
      )
        for (const { id } of prepares)
          // Named after the Insight, so it is asked for once.
          await recordMessage(inner, {
            type: 'prepare proposal',
            id: messageIdFor(`prepare-proposal:${id}`),
            payload: { insightId: id },
          })
      return changes
    })
  } catch (error) {
    log({
      service: 'api',
      event: 'insights not noticed',
      reason: errorIdentity(error),
    })
    return []
  }
}

// The prepared turn's ports, at the moment each step runs, since its steps may be hours apart.
const preparingPorts = (
  asAthlete: AsAthlete,
  services: CoachServices,
  insightId: string
) => {
  const { id } = preparedIdsOf(insightId)
  // Nobody reads a prepared turn as it is answered, and its explanation is about the change, so it shows no card; time off is the Athlete's own word, so it drafts none.
  return {
    id,
    ports: coachPortsOf(
      asAthlete,
      services,
      id,
      new Date(),
      (tool) => tool !== 'show_card' && tool !== 'draft_time_off'
    ),
  }
}

// Why the Coach may not prepare a Proposal for the Insight, or the Insight; checked at each step that may cost or draft, since a turn can last hours.
const preparable = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  insightId: string
) => {
  const [row] = await athlete.tx
    .select()
    .from(insights)
    .where(
      and(eq(insights.athleteId, athlete.athleteId), eq(insights.id, insightId))
    )
  if (row === undefined || row.passedOn !== null) return 'no open insight'
  if (row.dismissedAt !== null) return 'insight dismissed'
  if (!(await agreedToCoach(athlete))) return 'coach off'
  const noAccess = await whyNoAccess(athlete, launch)
  if (noAccess !== undefined) return noAccess
  if (!(await coachSettingsOf(athlete)).prepareProposals)
    return 'preparing proposals off'
  return insightOf(row)
}

/**
 * Starts the turn in which the Coach looks into one Insight on its own and
 * prepares a Proposal for it, through the Message Batches API, as
 * coaching/README.md describes under When the Coach acts on its own: once
 * per Insight, only while it is open, not dismissed and preparing Proposals
 * is on, and only below the near-cap line of the Spend Cap. The turn is
 * kept as any other, in a Conversation of its own, from `startedAt`, so
 * starting it again finds it. Answers `open`, or why it does not go on.
 */
export const startPreparing = async (
  asAthlete: AsAthlete,
  services: OwnTurnServices,
  insightId: string,
  startedAt: Date
): Promise<string> => {
  const found = await asAthlete((athlete) =>
    preparable(athlete, services.launch, insightId)
  )
  if (typeof found === 'string') return found
  const { ports } = preparingPorts(asAthlete, services, insightId)
  return openBatched(
    ports,
    { ...preparedIdsOf(insightId), text: preparePrompt(found), insightId },
    startedAt
  )
}

/** Sends the prepared turn's next call to the model as a batch, or answers how the turn ended instead, ending it once the Insight may no longer have one prepared. */
export const sendPreparing = async (
  asAthlete: AsAthlete,
  services: OwnTurnServices,
  insightId: string,
  step: { readonly call: number; readonly attempt: number }
): Promise<{ readonly batchId: string } | { readonly outcome: string }> => {
  const { id, ports } = preparingPorts(asAthlete, services, insightId)
  const found = await asAthlete((athlete) =>
    preparable(athlete, services.launch, insightId)
  )
  if (typeof found === 'string') {
    await abandonBatched(ports, id)
    return { outcome: found }
  }
  return sendBatched(ports, id, step)
}

/** Whether the batch holding a call has ended. */
export const batchEndedFor = (services: CoachServices, batchId: string) =>
  batchEnded(services, batchId)

/** Reads the call's result and keeps it, as collectBatched in app/batched-turn.ts describes. */
export const readPreparing = (
  asAthlete: AsAthlete,
  services: CoachServices,
  insightId: string,
  step: {
    readonly call: number
    readonly attempt: number
    readonly batchId: string
  }
) => {
  const { id, ports } = preparingPorts(asAthlete, services, insightId)
  return collectBatched(ports, id, step)
}

/** Runs the tools the call asked for, once the Insight may still have a Proposal prepared; the Insight points at the first Proposal one drafts, if it still points at none. */
export const answerPreparing = async (
  asAthlete: AsAthlete,
  services: OwnTurnServices,
  insightId: string
): Promise<string> => {
  const { id, ports } = preparingPorts(asAthlete, services, insightId)
  const found = await asAthlete((athlete) =>
    preparable(athlete, services.launch, insightId)
  )
  if (typeof found === 'string') {
    await abandonPreparing(asAthlete, services, insightId)
    return found
  }
  let drafted: string | undefined
  const next = await answerBatched(ports, id, (event) => {
    if (event.type === 'proposal') drafted ??= event.proposalId
  })
  const proposalId = drafted
  if (proposalId !== undefined)
    await asAthlete((athlete) =>
      suggestPrepared(athlete, insightId, proposalId)
    )
  return next
}

/** Ends a prepared turn whose steps broke, `failed`; the Insight still points at a Proposal it drafted before. */
export const abandonPreparing = async (
  asAthlete: AsAthlete,
  services: CoachServices,
  insightId: string
) => {
  const { id, ports } = preparingPorts(asAthlete, services, insightId)
  const proposalId = draftedProposalOf(
    (await ports.turns.progress(id))?.toolCalls ?? []
  )
  const outcome = await abandonBatched(ports, id)
  if (proposalId !== undefined)
    await asAthlete((athlete) =>
      suggestPrepared(athlete, insightId, proposalId)
    )
  return outcome
}

/** Deletes at Anthropic the batches the prepared turn sent; false while one still runs. */
export const clearPreparing = (
  asAthlete: AsAthlete,
  services: CoachServices,
  insightId: string
) => {
  const { id, ports } = preparingPorts(asAthlete, services, insightId)
  return deleteBatches(ports, id)
}

// Erasing an account and the hourly run wait on it, so a stalled gateway counts as unavailable within seconds, not after the SDK's 10 minutes and 2 retries.
const cleanupClient = (claude: ClaudeSettings) =>
  claudeClient(claude).withOptions({ timeout: 10_000, maxRetries: 0 })

/** Deletes at Anthropic every Message Batch the Coach sent for the Athlete; false while one still runs or Anthropic cannot answer, and ClaudeRefused when it refused. */
export const deleteCoachBatches = async (
  asAthlete: AsAthlete,
  claude: ClaudeSettings
): Promise<boolean | ClaudeRefused> => {
  try {
    return await deleteBatches({
      claude: cleanupClient(claude),
      batches: postgresCoachBatches(asAthlete),
    })
  } catch (error) {
    if (error instanceof APIError && error.status !== undefined)
      return new ClaudeRefused(error.status)
    throw error
  }
}

/** Deletes at Anthropic what sends whose answer was lost made, as sweepLostSends in app/batched-turn.ts describes; run hourly. */
export const sweepLostBatches = (
  connection: JobsConnection,
  claude: ClaudeSettings
): Promise<number> =>
  sweepLostSends({
    claude: cleanupClient(claude),
    lostSends: postgresLostSends(connection),
    now: () => new Date(),
  })

/** Whether the Athlete has a Message Batch the Coach sent, or is sending, still recorded; erasing waits until none is. */
export const sendsBatches = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<boolean> =>
  (
    await tx
      .select({ athleteId: batches.athleteId })
      .from(batches)
      .where(eq(batches.athleteId, athleteId))
      .limit(1)
  ).length === 1

// Drafting tools a Workout Review may use while preparing Proposals is on; it never drafts a Pain Report, since pain the Athlete answered has reached the pain rule already.
const PROPOSING: ReadonlySet<string> = new Set([
  'propose_workout_option',
  'propose_exercise_change',
  'propose_scenario',
])

/**
 * Has the Coach write the Workout Review of an Activity that stood out, or,
 * `again`, add to it once after a rating changed what it says, as
 * coaching/README.md describes under Workout Reviews: only while looking at
 * Activities is on, only below the near-cap line of the Spend Cap, in a
 * Conversation of its own named after the Activity, so each turn is taken
 * once. It drafts at most one Proposal, and only while preparing Proposals
 * is on; adding to it drafts nothing. Answers what happened, for the log,
 * `answering` while another try may still be running, which is asked again later.
 */
export const writeWorkoutReview = async (
  asAthlete: AsAthlete,
  services: OwnTurnServices,
  {
    activityId,
    again,
  }: { readonly activityId: string; readonly again: boolean },
  now: Date = new Date()
): Promise<string> => {
  const ids = workoutReviewIdsOf(activityId)
  const found = await asAthlete(async (athlete) => {
    if (!(await agreedToCoach(athlete))) return 'coach off'
    const noAccess = await whyNoAccess(athlete, services.launch)
    if (noAccess !== undefined) return noAccess
    const settings = await coachSettingsOf(athlete)
    if (!settings.lookAtActivities) return 'looking at activities off'
    const standing = await whyActivityStandsOut(
      athlete,
      activityId,
      (from, until) => workoutsPlannedBetween(athlete, from, until)
    )
    if (standing === null) return 'not matched'
    const [review] = await athlete.tx
      .select({ outcome: turns.outcome, startedAt: turns.startedAt })
      .from(turns)
      .where(and(eq(turns.athleteId, athlete.athleteId), eq(turns.id, ids.id)))
    return {
      ...standing,
      mayPropose: settings.prepareProposals,
      review: review ?? null,
    }
  })
  if (typeof found === 'string') return found
  const first = startsAnew(found.review, now)
  if (first && found.reasons.length === 0) return 'stands out no more'
  const outcome = found.review?.outcome
  if (!first && !(again && outcome === 'answered'))
    return outcome === null ? 'answering' : 'written already'
  const id = first ? ids.id : ids.againId
  // The review shows the Workout's planned against done itself, so the turn shows no card of its own; time off is the Athlete's own word, so it drafts none.
  const uses = (tool: string) =>
    tool !== 'report_pain' &&
    tool !== 'draft_time_off' &&
    tool !== 'show_card' &&
    (first && found.mayPropose ? true : !PROPOSING.has(tool))
  return ask(
    coachPortsOf(asAthlete, services, id, now, uses),
    {
      id,
      conversationId: ids.conversationId,
      activityId,
      text: first
        ? workoutReviewPrompt({ activityId, ...found })
        : reviewAgainPrompt(found.day),
    },
    () => {}
  )
}
