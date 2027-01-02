import { gotNoAnswer, type NoAnswer } from '@/api/status'

import { afterRefresh } from './refresh'

/** Why TrainWise could not say whether a Provider is connected; `failed` is a fault of its own. */
export type NotChecked = NoAnswer | 'failed'

/** Without `why` the answer may still come. */
export interface Unknown {
  readonly status: 'unknown'
  readonly why?: NotChecked
}

/** What a check that failed leaves the phone knowing. */
export const unknownAfter = ({
  reason,
}: {
  readonly reason: string
}): Unknown => ({
  status: 'unknown',
  why: gotNoAnswer(reason) ? reason : 'failed',
})

/**
 * Whether one Provider is connected, asked of TrainWise once per session and
 * kept outside React, so every screen agrees on it. After an answer that
 * never came, `reached` asks again, so a screen fills in by itself.
 */
export const connectionCheck = <T extends { readonly status: string }>({
  checking,
  ask,
  holdMs,
}: {
  readonly checking: T
  readonly ask: () => Promise<T | Unknown>
  /** How long the first check may hold the app back; its answer still counts when it comes. */
  readonly holdMs?: number
}) => {
  let session: string | undefined
  let state: T | Unknown = checking
  // An action whose own answer never came, so what was known may no longer be true.
  let doubted = false
  let asking = false
  // Moves on with every answer settled, so a check can tell an action overtook it.
  let generation = 0
  const listeners = new Set<() => void>()

  const show = (next: T | Unknown) => {
    state = next
    for (const listener of listeners) listener()
  }

  const settle = (sessionId: string, next: T | Unknown): void => {
    if (sessionId !== session) return
    generation += 1
    if (next.status !== 'unknown') doubted = false
    show(next)
  }

  const askNow = async (sessionId: string): Promise<void> => {
    const startedAt = generation
    asking = true
    try {
      const answer = await ask()
      if (sessionId !== session) return
      const next = afterRefresh(state, answer, generation !== startedAt)
      if (answer.status !== 'unknown') doubted = false
      if (next !== undefined) settle(sessionId, next)
    } finally {
      asking = false
    }
  }

  return {
    session: () => session,
    current: (sessionId: string): T | Unknown =>
      session === sessionId ? state : checking,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    settle,
    /** Asks once per session. */
    start: (sessionId: string): void => {
      if (session === sessionId) return
      session = sessionId
      state = checking
      doubted = false
      if (holdMs !== undefined)
        setTimeout(() => {
          if (session === sessionId && state === checking)
            show({ status: 'unknown' })
        }, holdMs)
      void askNow(sessionId)
    },
    /** Asks again, keeping what is known until TrainWise says otherwise. */
    refresh: async (): Promise<void> => {
      if (session !== undefined) await askNow(session)
    },
    /** After an action TrainWise did not answer: it may have been done. */
    doubt: (): void => {
      doubted = true
      for (const listener of listeners) listener()
    },
    /** Whether such an action still stands without an answer. */
    inDoubt: (): boolean => doubted,
    /** TrainWise has just answered something else, so what it could not say before is asked again. */
    reached: (): void => {
      if (session === undefined || asking) return
      if (doubted || state.status === 'unknown') void askNow(session)
    },
  }
}
