import { CoachStopped } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'

import { callApi, streamApi } from '@/api/client'
import { type Database, onClose } from '@/db/database'
import { readWaiting } from '@/consents/consents'
import { newId, sendNow } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { updateNow } from '@/update/background'

import { type Asked, answerTurn } from './answer'
import { land, takeOff } from './in-flight'
import { endTurn } from './rows'
import type { TurnRow } from './turn'

// How to stop following each message being sent, by its ID.
const following = new Map<string, () => void>()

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
  const leave = () => {
    open = false
  }
  onClose(db, leave)
  following.set(asked.id, leave)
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
    if (open) endTurn(db, asked.id, 'dropped')
  } finally {
    following.delete(asked.id)
    land(asked.id)
  }
}

/**
 * Stops the Coach answering a message: the phone shows none of its answer and
 * can ask again at once, and TrainWise calls the model no more for it. Only
 * the phone stops listening, never the request, since one cut off counts
 * against this month's limit at the most it might have cost.
 */
export const stopCoach = async (db: Database, turn: TurnRow): Promise<void> => {
  following.get(turn.id)?.()
  endTurn(db, turn.id, 'stopped')
  await callApi(`/v1/coach/messages/${turn.id}/stop`, CoachStopped, {
    method: 'POST',
  })
  // What it drafted before it stopped still waits for the Athlete, and comes with an Update.
  if (turn.proposalIds.length > 0) await updateNow(db)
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

/** Asks again after a turn ended without an answer; a failed or stopped one is settled, so it is sent as a new message. */
export const tryAgain = (db: Database, turn: TurnRow): Promise<void> =>
  askCoach(
    db,
    turn.outcome === 'failed' || turn.outcome === 'stopped'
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
