import * as Sentry from '@sentry/cloudflare'

import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  type ClaudeSettings,
  ClearingRefused,
  type CoachPorts,
  claudeClient,
  prepareProposal,
  SpendNearCap,
  ToolFailed,
  writeWorkoutReview,
} from '@/domain/contexts/coaching'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, type QueuedMessage } from '@/domain/outbox'
import { errorIdentity, log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

const SERVICE = 'jobs'

/** The Athlete went, such as erased, between two of the turn's transactions. */
class AthleteGone extends Error {
  override readonly name = 'AthleteGone'
}

const noWork = async () => {}

type Services = Pick<
  CoachPorts,
  'claude' | 'nearCap' | 'rejected' | 'used' | 'failed'
>

// What a turn reports, logged, and sent to Sentry under its message's type.
const servicesFor = (claude: ClaudeSettings, pattern: string): Services => {
  const context = { contexts: { [ROUTE_CONTEXT]: { pattern } } }
  return {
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
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const real =
    typeof turn !== 'string' &&
    (await asRealAthlete(connection, message.athleteId, async () => true))
  if (typeof turn === 'string' || real !== true)
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: typeof turn === 'string' ? turn : 'not a real athlete',
    }
  // Each read and write a transaction of its own, as in the API, so none waits on the model.
  const asAthlete: AsAthlete = async (work) => {
    const done = await asRealAthlete(
      connection,
      message.athleteId,
      async (athlete) => ({ value: await work(athlete) })
    )
    if (done === undefined) throw new AthleteGone()
    return done.value
  }
  const outcome = await turn(asAthlete)
  return { delivered: await handleOnce(connection, message, noWork), outcome }
}

/** Has the Coach prepare a Proposal for an Insight an Update raised. */
export const deliverPrepareProposal = (
  connection: JobsConnection,
  claude: ClaudeSettings,
  message: QueuedMessage
) => {
  const { insightId } = message.payload
  return deliverTurn(
    connection,
    message,
    typeof insightId === 'string'
      ? (asAthlete) =>
          prepareProposal(
            asAthlete,
            servicesFor(claude, message.type),
            insightId
          )
      : 'no insight'
  )
}

/** Has the Coach write the Workout Review of an Activity that stood out, or add to it after a rating. */
export const deliverWriteWorkoutReview = (
  connection: JobsConnection,
  claude: ClaudeSettings,
  message: QueuedMessage
) => {
  const { activityId, again } = message.payload
  return deliverTurn(
    connection,
    message,
    typeof activityId === 'string'
      ? (asAthlete) =>
          writeWorkoutReview(asAthlete, servicesFor(claude, message.type), {
            activityId,
            again: again === true,
          })
      : 'no activity'
  )
}
