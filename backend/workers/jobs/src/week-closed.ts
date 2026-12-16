import { asRealAthlete, trackedUserOf } from '@/domain/contexts/athletes'
import { judgedWeekOf } from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, type QueuedMessage } from '@/domain/outbox'
import {
  capturePostHogEvent,
  type PostHogSettings,
} from '@/domain/platform/posthog'

import { RetryLater } from './retry'

const noWork = async () => {}

/*
 * Sends PostHog one `week_closed` for a Week judged as it closed, carrying
 * only whether it was kept, so Kept Weeks and retention can be measured
 * without the app open. Only under the user ID trackedUserOf answers, read
 * now, so a choice changed since the Week closed counts. It is timed at the
 * judgement and carries the message's ID, made from the Athlete and the
 * Week, so PostHog keeps one however often it arrives; the send happens in
 * handleOnce's transaction, so a message handled already sends nothing, and
 * PostHog down rolls it back for the queue to retry.
 */
export const deliverWeekClosed = async (
  connection: JobsConnection,
  settings: PostHogSettings,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { weekOf } = message.payload
  const judged =
    typeof weekOf === 'string'
      ? await asRealAthlete(connection, message.athleteId, (athlete) =>
          judgedWeekOf(athlete, weekOf)
        )
      : undefined
  const userId = await connection.acrossAthletes((tx) =>
    trackedUserOf(tx, message.athleteId)
  )
  if (judged === undefined || userId === undefined)
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: 'not sent',
    }
  let outcome = 'already sent'
  const delivered = await handleOnce(connection, message, async () => {
    const capture = await capturePostHogEvent(settings, {
      event: 'week_closed',
      distinctId: userId,
      uuid: message.id,
      timestamp: judged.judgedAt,
      properties: { kept: judged.kept },
    })
    if (capture.outcome === 'unavailable')
      throw new RetryLater('PostHogUnavailable', capture.retryAfterSeconds)
    outcome = capture.outcome
  })
  return { delivered, outcome }
}
