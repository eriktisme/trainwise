import * as Sentry from '@sentry/react-native'

import { streamApi } from '@/api/client'
import { type Database, onClose } from '@/db/database'
import { readWaiting } from '@/consents/consents'
import { newId, sendNow } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { updateNow } from '@/update/background'

import { type Asked, answerTurn } from './answer'
import { land, takeOff } from './in-flight'
import type { TurnRow } from './turn'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Sends one message to the Coach and writes its answer into the phone's
 * database as it streams, so every screen showing the Conversation follows
 * it. The message is kept on the phone before anything is sent, so the
 * Conversation shows it, and that the Coach is working, at once. Sending the
 * same message again never asks the model twice, so Try again is safe. It
 * never rejects: a turn it could not finish shows as dropped.
 */
export const askCoach = async (db: Database, asked: Asked): Promise<void> => {
  if (!takeOff(asked.id)) return
  let open = true
  onClose(db, () => {
    open = false
  })
  try {
    // TrainWise asks Anthropic nothing until it has the Athlete's turning the Coach on, so that goes first.
    if (readWaiting(db, 'coach')) await sendNow(db)
    const turn = await answerTurn({
      db,
      asked,
      stream: async (body, onText) => {
        const sent = await streamApi('/v1/coach/messages', body, onText)
        // A refusal this build should never get, such as the Coach off while the phone shows it on; the API reports its own 5xx.
        // An error with a name and a status, since a crash report keeps only those.
        // A subscription can end between two Updates, so that refusal is no mistake.
        if (!sent.ok && sent.reason === 'rejected' && sent.status !== 402)
          Sentry.captureException(
            Object.assign(new Error('Coach message refused'), {
              name: 'CoachMessageRefused',
              status: sent.status,
            })
          )
        return sent
      },
      wait,
      isOpen: () => open,
    })
    // A Proposal the Coach drafted arrives with an Update, as any other; so does TrainWise's answer to whether the Coach is on, or the subscription ended.
    if (
      open &&
      turn !== undefined &&
      (turn.proposalIds.length > 0 ||
        turn.outcome === 'coach off' ||
        turn.outcome === 'subscription ended')
    )
      await updateNow(db)
  } catch (error) {
    Sentry.captureException(error)
  } finally {
    land(asked.id)
  }
}

/** Asks the Coach a new message in a Conversation. */
export const askAnew = (
  db: Database,
  conversationId: string,
  question: string
): Promise<void> => {
  tell('coach_asked')
  return askCoach(db, {
    id: newId(),
    conversationId,
    question,
    askedAt: new Date(),
  })
}

/** Asks again after a turn ended without an answer; a failed one is settled, so it is sent as a new message. */
export const tryAgain = (db: Database, turn: TurnRow): Promise<void> =>
  askCoach(
    db,
    turn.outcome === 'failed'
      ? {
          id: newId(),
          conversationId: turn.conversationId,
          question: turn.question,
          askedAt: new Date(),
        }
      : turn
  )

/** Starts a new Conversation with a first message, and answers the IDs it made. */
export const startConversation = (
  db: Database,
  question: string
): { readonly conversationId: string; readonly answered: Promise<void> } => {
  const conversationId = newId()
  return { conversationId, answered: askAnew(db, conversationId, question) }
}
