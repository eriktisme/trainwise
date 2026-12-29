import { useAuth } from '@clerk/expo'
import {
  type ExportToken,
  ExportTokenState,
  MadeExportToken,
} from '@repo/contracts'
import { useSyncExternalStore } from 'react'

import { callApi } from '@/api/client'

/*
 * The Athlete's Export Token, asked of TrainWise each time its screen opens:
 * it is not on the phone's database, since only the server holds it, and
 * making, renewing or deleting it needs TrainWise anyway. Asking each time
 * keeps when a script last used it current, so a token used by someone else
 * shows.
 */

export type ExportTokenStatus =
  | { readonly status: 'checking' }
  | { readonly status: 'none' }
  | { readonly status: 'held'; readonly token: ExportToken }
  /** No answer, such as with no signal. */
  | { readonly status: 'unknown' }

const CHECKING: ExportTokenStatus = { status: 'checking' }
const UNKNOWN: ExportTokenStatus = { status: 'unknown' }

let session: string | undefined
let state: ExportTokenStatus = CHECKING
const listeners = new Set<() => void>()

const settle = (sessionId: string, next: ExportTokenStatus) => {
  if (sessionId !== session) return
  state = next
  for (const listener of listeners) listener()
}

const statusOf = (token: ExportToken | null): ExportTokenStatus =>
  token === null ? { status: 'none' } : { status: 'held', token }

const check = async (): Promise<ExportTokenStatus> => {
  const answer = await callApi('/v1/export-token', ExportTokenState)
  return answer.ok ? statusOf(answer.data.token) : UNKNOWN
}

const startChecking = (sessionId: string) => {
  if (session !== sessionId) {
    session = sessionId
    state = CHECKING
  }
  // What it showed last stays on screen until TrainWise answers, and with no signal.
  void check().then((next) => {
    if (next !== UNKNOWN || state === CHECKING) settle(sessionId, next)
  })
}

const checkAgain = async (sessionId: string): Promise<undefined> => {
  settle(sessionId, CHECKING)
  settle(sessionId, await check())
  return undefined
}

// After an action without a good answer, since it may have been done all the same.
const lookAgain = async (sessionId: string): Promise<void> =>
  settle(sessionId, await check())

/** Makes a new token, replacing any before it; answers it, shown this once, or undefined when TrainWise did not answer. */
const make = async (sessionId: string): Promise<string | undefined> => {
  const made = await callApi('/v1/export-token', MadeExportToken, {
    method: 'POST',
  })
  if (!made.ok) {
    await lookAgain(sessionId)
    return undefined
  }
  const { token, ...kept } = made.data
  settle(sessionId, { status: 'held', token: kept })
  return token
}

const renew = async (sessionId: string): Promise<boolean> => {
  const renewed = await callApi('/v1/export-token/renew', ExportTokenState, {
    method: 'POST',
  })
  if (renewed.ok) settle(sessionId, statusOf(renewed.data.token))
  else await lookAgain(sessionId)
  return renewed.ok
}

const remove = async (sessionId: string): Promise<boolean> => {
  const removed = await callApi('/v1/export-token', ExportTokenState, {
    method: 'DELETE',
  })
  if (removed.ok) settle(sessionId, statusOf(removed.data.token))
  else await lookAgain(sessionId)
  return removed.ok
}

/** The Athlete's Export Token; each action answers whether TrainWise did it. */
export const useExportToken = () => {
  const { sessionId } = useAuth()
  const id = sessionId ?? ''
  const current = useSyncExternalStore(
    (listener) => {
      if (listeners.size === 0) startChecking(id)
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (session === id ? state : CHECKING)
  )
  return {
    state: current,
    make: () => make(id),
    renew: () => renew(id),
    remove: () => remove(id),
    recheck: () => checkAgain(id),
  }
}
