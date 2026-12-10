import { streamApi } from '@/api/client'
import type { Database } from '@/db/database'
import { newId } from '@/outbox/send'
import { updateNow } from '@/update/background'

import { readEvents } from './events'
import { startTurn, writeTurn } from './rows'
import { type TurnRow, turnAfter } from './turn'

// While an earlier request still answers the same message, how long to wait before asking again, and for how many tries.
const ANSWERING_WAIT_MS = 3000
const ANSWERING_TRIES = 40

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Asked = Pick<TurnRow, 'id' | 'conversationId' | 'question' | 'askedAt'>

/**
 * Sends one message to the Coach and writes its answer into the phone's
 * database as it streams, so every screen showing the Conversation follows
 * it. The message is kept on the phone before anything is sent, so the
 * Conversation shows it, and that the Coach is working, at once. Sending the
 * same message again never asks the model twice, so Try again is safe.
 */
export const askCoach = async (db: Database, asked: Asked): Promise<void> => {
  for (let tries = 1; ; tries += 1) {
    let turn = startTurn(db, asked)
    let rest = ''
    let ended = false
    let answering = false
    await streamApi(
      '/v1/coach/messages',
      {
        id: asked.id,
        conversationId: asked.conversationId,
        text: asked.question,
      },
      (text) => {
        const read = readEvents(rest + text)
        rest = read.rest
        for (const event of read.events) {
          if (event.type === 'done')
            if (event.outcome === 'answering') answering = true
            else ended = true
          turn = turnAfter(turn, event)
        }
        if (read.events.length > 0) writeTurn(db, turn)
      }
    )
    if (answering && tries < ANSWERING_TRIES) {
      await wait(ANSWERING_WAIT_MS)
      continue
    }
    // With no ending, the phone lost the answer: it says so and offers to ask again.
    if (!ended) writeTurn(db, { ...turn, outcome: 'dropped' })
    // A Proposal the Coach drafted arrives with an Update, as any other.
    if (turn.proposalIds.length > 0) await updateNow(db)
    return
  }
}

/** Starts a new Conversation with a first message, and answers the IDs it made. */
export const startConversation = (
  db: Database,
  question: string
): { readonly conversationId: string; readonly answered: Promise<void> } => {
  const conversationId = newId()
  return {
    conversationId,
    answered: askCoach(db, {
      id: newId(),
      conversationId,
      question,
      askedAt: new Date(),
    }),
  }
}
