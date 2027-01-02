import type { ApiResult } from '@/api/client'
import { gotNoAnswer } from '@/api/status'
import type { PhoneDatabase } from '@/update/update'

import { readEvents } from './events'
import { startTurn, writeTurn } from './rows'
import { type TurnRow, turnAfter } from './turn'

// While an earlier request still answers the same message, how long to wait before asking again, and for how many tries.
export const ANSWERING_WAIT_MS = 3000
export const ANSWERING_TRIES = 40

export type Asked = Pick<
  TurnRow,
  'id' | 'conversationId' | 'question' | 'askedAt'
>

/** Sends a message and hands each piece of the streamed answer to `onText`, as `streamApi` does. */
export type Stream = (
  body: {
    readonly id: string
    readonly conversationId: string
    readonly text: string
  },
  onText: (text: string) => void
) => Promise<{ readonly ok: true } | Extract<ApiResult<never>, { ok: false }>>

// Why the phone has no answer, from how the request ended: only a request that got no answer from TrainWise dropped.
const missingOf = (
  sent: Awaited<ReturnType<Stream>>
): Extract<
  TurnRow['outcome'],
  | 'dropped'
  | 'rate limited'
  | 'signed out'
  | 'coach off'
  | 'subscription ended'
  | 'failed'
> => {
  if (sent.ok || gotNoAnswer(sent.reason)) return 'dropped'
  if (sent.reason === 'rate limited' || sent.reason === 'signed out')
    return sent.reason
  if (sent.status === 402) return 'subscription ended'
  // The one 403 the Coach answers: TrainWise holds no agreement to it, such as from a build that never asked.
  return sent.status === 403 ? 'coach off' : 'failed'
}

/**
 * Sends one message to the Coach and writes its answer into the phone's
 * database as it streams. While an earlier request still answers it, it asks
 * again until that one settles, and gives up after `ANSWERING_TRIES`, well
 * before the API would take the turn over. It stops writing once `isOpen`
 * says the database closed, such as on signing out, and then answers
 * undefined; otherwise the turn as it ended.
 */
export const answerTurn = async ({
  db,
  asked,
  stream,
  wait,
  isOpen,
}: {
  readonly db: PhoneDatabase
  readonly asked: Asked
  readonly stream: Stream
  readonly wait: (ms: number) => Promise<unknown>
  readonly isOpen: () => boolean
}): Promise<TurnRow | undefined> => {
  for (let tries = 1; isOpen(); tries += 1) {
    let turn = startTurn(db, asked)
    let rest = ''
    let ending: 'ended' | 'answering' | undefined
    const sent = await stream(
      {
        id: asked.id,
        conversationId: asked.conversationId,
        text: asked.question,
      },
      (text) => {
        if (!isOpen()) return
        const read = readEvents(rest + text)
        rest = read.rest
        for (const event of read.events) {
          if (event.type === 'done')
            ending = event.outcome === 'answering' ? 'answering' : 'ended'
          turn = turnAfter(turn, event)
        }
        if (read.events.length > 0) writeTurn(db, turn)
      }
    )
    if (!isOpen()) return undefined
    if (ending === 'ended') return turn
    if (ending === 'answering' && tries < ANSWERING_TRIES) {
      await wait(ANSWERING_WAIT_MS)
      continue
    }
    const ended: TurnRow = {
      ...turn,
      outcome: ending === 'answering' ? 'still answering' : missingOf(sent),
    }
    writeTurn(db, ended)
    return ended
  }
  return undefined
}
