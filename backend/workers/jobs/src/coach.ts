import * as Sentry from '@sentry/cloudflare'

import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  abandonPreparing,
  AthleteGone,
  answerPreparing,
  clearPreparing,
  type AsAthlete,
  batchEndedFor,
  type CallUse,
  type ClaudeSettings,
  ClearingRefused,
  type CoachPorts,
  claudeClient,
  readPreparing,
  sendPreparing,
  SpendNearCap,
  startPreparing,
  ToolFailed,
  writeWorkoutReview,
} from '@/domain/contexts/coaching'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, type QueuedMessage } from '@/domain/outbox'
import { errorIdentity } from '@repo/contracts'
import type { LaunchSettings } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import type { Delivered } from './handled'
import { RetryLater } from './retry'

const SERVICE = 'jobs'

const noWork = async () => {}

// Each read and write a transaction of its own, as in the API, so none waits on the model.
const asAthleteOn =
  (connection: JobsConnection, athleteId: string): AsAthlete =>
  async (work) => {
    const done = await asRealAthlete(
      connection,
      athleteId,
      async (athlete) => ({
        value: await work(athlete),
      })
    )
    if (done === undefined) throw new AthleteGone()
    return done.value
  }

type Services = Pick<
  CoachPorts,
  'claude' | 'nearCap' | 'rejected' | 'used' | 'failed'
> & { readonly launch: LaunchSettings }

// What a turn reports, logged, and sent to Sentry under its message's type.
const servicesFor = (
  claude: ClaudeSettings,
  launch: LaunchSettings,
  pattern: string
): Services => {
  const context = { contexts: { [ROUTE_CONTEXT]: { pattern } } }
  return {
    launch,
    claude: claudeClient(claude, undefined, () => {
      log({ service: SERVICE, event: 'coach clearing refused' })
      Sentry.captureException(new ClearingRefused(), context)
    }),
    nearCap: () => {
      log({ service: SERVICE, event: 'coach spend near cap' })
      Sentry.captureException(new SpendNearCap(), context)
    },
    rejected: (tool, paths) =>
      log({
        service: SERVICE,
        event: 'coach tool input rejected',
        tool,
        reason: paths.join(', '),
      }),
    used: ({ outcome, ...use }) =>
      log({
        service: SERVICE,
        event: 'coach turn used',
        reason: outcome,
        ...use,
      }),
    failed: (error) => {
      log({
        service: SERVICE,
        event: 'coach failed',
        ...(error instanceof ToolFailed
          ? { tool: error.tool, reason: errorIdentity(error.cause) }
          : { reason: errorIdentity(error) }),
      })
      Sentry.captureException(error, context)
    },
  }
}

/*
 * Has the Coach take a turn on its own for the message's Athlete, as
 * coaching/README.md describes under When the Coach acts on its own. The
 * turn is named after what it is for, so a message delivered twice finds it
 * kept and never asks the model again, and the record that it was handled
 * comes after, since the turn's own short transactions cannot share one. It
 * acts for the Athlete only through asRealAthlete, never for a Synthetic one.
 */
const deliverTurn = async (
  connection: JobsConnection,
  message: QueuedMessage,
  turn: ((asAthlete: AsAthlete) => Promise<string>) | string
): Promise<Delivered> => {
  const real =
    typeof turn !== 'string' &&
    (await asRealAthlete(connection, message.athleteId, async () => true))
  if (typeof turn === 'string' || real !== true)
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: typeof turn === 'string' ? turn : 'not a real athlete',
    }
  const outcome = await turn(asAthleteOn(connection, message.athleteId))
  return { delivered: await handleOnce(connection, message, noWork), outcome }
}

/** What the PrepareProposal Workflow is started with: IDs alone. */
export interface PrepareParams {
  readonly athleteId: string
  readonly insightId: string
}

/**
 * Has the Coach prepare a Proposal for an Insight an Update raised, by
 * starting the PrepareProposal Workflow, named after the Insight, so a
 * message delivered twice finds it started.
 */
export const deliverPrepareProposal = (
  connection: JobsConnection,
  workflow: Workflow<PrepareParams>,
  message: QueuedMessage
) => {
  const { insightId } = message.payload
  return deliverTurn(
    connection,
    message,
    typeof insightId === 'string'
      ? async () => {
          const id = `prepare-${insightId}`
          try {
            await workflow.create({
              id,
              params: { athleteId: message.athleteId, insightId },
            })
          } catch (error) {
            await workflow.get(id).catch(() => {
              throw error
            })
            return 'preparing already'
          }
          return 'preparing'
        }
      : 'no insight'
  )
}

/** What each step of a prepared turn does, each in a connection of its own, as the Workflow runs them. */
/** What a step of the PrepareProposal Workflow answers once the Athlete was erased, which ends it. */
export const ATHLETE_GONE = 'athlete gone'

export const preparingSteps = (
  withConnection: <T>(
    use: (connection: JobsConnection) => Promise<T>
  ) => Promise<T>,
  claude: ClaudeSettings,
  launch: LaunchSettings,
  { athleteId, insightId }: PrepareParams
) => {
  const services = servicesFor(claude, launch, 'prepare proposal')
  // An erased Athlete is no failure, and trying the step again finds them no more either.
  const asAthlete = async <T>(
    work: (asAthlete: AsAthlete) => Promise<T>
  ): Promise<T | typeof ATHLETE_GONE> => {
    try {
      return await withConnection((connection) =>
        work(asAthleteOn(connection, athleteId))
      )
    } catch (error) {
      if (error instanceof AthleteGone) return ATHLETE_GONE
      throw error
    }
  }
  return {
    start: (startedAt: Date) =>
      asAthlete((each) => startPreparing(each, services, insightId, startedAt)),
    send: (step: { readonly call: number; readonly attempt: number }) =>
      asAthlete((each) => sendPreparing(each, services, insightId, step)),
    ended: (batchId: string) => batchEndedFor(services, batchId),
    read: (step: {
      readonly call: number
      readonly attempt: number
      readonly batchId: string
    }) => asAthlete((each) => readPreparing(each, services, insightId, step)),
    answer: () =>
      asAthlete((each) => answerPreparing(each, services, insightId)),
    abandon: () =>
      asAthlete((each) => abandonPreparing(each, services, insightId)),
    // An erased Athlete's batches were deleted by erasing them.
    clear: async () =>
      (await asAthlete((each) => clearPreparing(each, services, insightId))) !==
      false,
    used: services.used,
    failed: services.failed,
  }
}

export { BatchesLeft } from '@/domain/contexts/coaching'
export type { CallUse }

/** Has the Coach write the Workout Review of an Activity that stood out, or add to it after a rating. */
export const deliverWriteWorkoutReview = (
  connection: JobsConnection,
  claude: ClaudeSettings,
  launch: LaunchSettings,
  message: QueuedMessage
) => {
  const { activityId, again } = message.payload
  return deliverTurn(
    connection,
    message,
    typeof activityId === 'string'
      ? async (asAthlete) => {
          const outcome = await writeWorkoutReview(
            asAthlete,
            servicesFor(claude, launch, message.type),
            { activityId, again: again === true }
          )
          // Another try may still be running, or died, so it is not handled yet; a try after STALE_MS takes a dead one over.
          if (outcome === 'answering') throw new RetryLater('ReviewAnswering')
          return outcome
        }
      : 'no activity'
  )
}
