import * as Sentry from '@sentry/cloudflare'

import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  type ClaudeSettings,
  ClearingRefused,
  claudeClient,
  prepareProposal,
  SpendNearCap,
  ToolFailed,
} from '@/domain/contexts/coaching'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, type QueuedMessage } from '@/domain/outbox'
import { errorIdentity, log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

const SERVICE = 'jobs'
const PATTERN = 'prepare proposal'

/** The Athlete went, such as erased, between two of the turn's transactions. */
class AthleteGone extends Error {
  override readonly name = 'AthleteGone'
}

const noWork = async () => {}

const reported = (error: unknown) => {
  log({
    service: SERVICE,
    event: 'coach failed',
    ...(error instanceof ToolFailed
      ? { tool: error.tool, reason: errorIdentity(error.cause) }
      : { reason: errorIdentity(error) }),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: PATTERN } },
  })
}

/*
 * Has the Coach prepare a Proposal for an Insight an Update raised, as
 * coaching/README.md describes under When the Coach acts on its own. The
 * turn is named after the Insight, so a message delivered twice finds it
 * kept and never asks the model again, and the record that it was handled
 * comes after, since the turn's own short transactions cannot share one. It
 * acts for the Athlete only through asRealAthlete, never for a Synthetic one.
 */
export const deliverPrepareProposal = async (
  connection: JobsConnection,
  claude: ClaudeSettings,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { insightId } = message.payload
  const real =
    typeof insightId === 'string' &&
    (await asRealAthlete(connection, message.athleteId, async () => true))
  if (typeof insightId !== 'string' || real !== true)
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome:
        typeof insightId === 'string' ? 'not a real athlete' : 'no insight',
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
  const outcome = await prepareProposal(
    asAthlete,
    {
      claude: claudeClient(claude, undefined, () => {
        log({ service: SERVICE, event: 'coach clearing refused' })
        Sentry.captureException(new ClearingRefused(), {
          contexts: { [ROUTE_CONTEXT]: { pattern: PATTERN } },
        })
      }),
      nearCap: () => {
        log({ service: SERVICE, event: 'coach spend near cap' })
        Sentry.captureException(new SpendNearCap(), {
          contexts: { [ROUTE_CONTEXT]: { pattern: PATTERN } },
        })
      },
      rejected: (tool, paths) =>
        log({
          service: SERVICE,
          event: 'coach tool input rejected',
          tool,
          reason: paths.join(', '),
        }),
      used: ({ outcome: turnOutcome, ...use }) =>
        log({
          service: SERVICE,
          event: 'coach turn used',
          reason: turnOutcome,
          ...use,
        }),
      failed: reported,
    },
    insightId
  )
  return { delivered: await handleOnce(connection, message, noWork), outcome }
}
