import { useAuth } from '@clerk/expo'
import { ConnectHevy, HevyConnection } from '@repo/contracts'
import { useSyncExternalStore } from 'react'

import { callApi } from '@/api/client'
import { useDatabase } from '@/db/context'
import { updateNow } from '@/update/background'

export type HevyState =
  | { readonly status: 'checking' }
  | { readonly status: 'connected'; readonly connectedAt: string }
  /** Hevy stopped accepting the key, such as after the Athlete deleted it there. */
  | {
      readonly status: 'lost'
      readonly connectedAt: string
      readonly lostAt: string
    }
  | { readonly status: 'not connected' }
  /** No answer, such as with no signal. */
  | { readonly status: 'unknown' }

/** Why connecting did not work: Hevy refused the key, or TrainWise or Hevy did not answer. */
export type HevyNotConnected = 'refused' | 'failed'

const CHECKING: HevyState = { status: 'checking' }
const UNKNOWN: HevyState = { status: 'unknown' }

// Kept outside React, asked once per session, so the account sheet and the Hevy screen agree.
let session: string | undefined
let state: HevyState = CHECKING
const listeners = new Set<() => void>()

const settle = (sessionId: string, next: HevyState) => {
  if (sessionId !== session) return
  state = next
  for (const listener of listeners) listener()
}

const check = async (): Promise<HevyState> => {
  const connection = await callApi('/v1/providers/hevy', HevyConnection)
  return connection.ok ? connection.data : UNKNOWN
}

const startChecking = (sessionId: string) => {
  if (session === sessionId) return
  session = sessionId
  state = CHECKING
  void check().then((next) => settle(sessionId, next))
}

const checkAgain = async (sessionId: string): Promise<undefined> => {
  settle(sessionId, CHECKING)
  settle(sessionId, await check())
  return undefined
}

const connect = async (
  sessionId: string,
  apiKey: string
): Promise<HevyNotConnected | undefined> => {
  const request = ConnectHevy.safeParse({ apiKey })
  if (!request.success) return 'refused'
  const connected = await callApi('/v1/providers/hevy', HevyConnection, {
    method: 'PUT',
    body: request.data,
  })
  if (connected.ok && connected.data.status === 'connected') {
    settle(sessionId, connected.data)
    return undefined
  }
  // The API answers 409 only when Hevy refused the key, with HevyRefusal's `refused`.
  return !connected.ok && connected.status === 409 ? 'refused' : 'failed'
}

const disconnect = async (sessionId: string): Promise<'failed' | undefined> => {
  const disconnected = await callApi('/v1/providers/hevy', HevyConnection, {
    method: 'DELETE',
  })
  if (!disconnected.ok) return 'failed'
  settle(sessionId, disconnected.data)
  return undefined
}

/** The Athlete's Connection to Hevy; each action answers why it failed, or nothing. */
export const useHevy = () => {
  const { sessionId } = useAuth()
  const id = sessionId ?? ''
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      startChecking(id)
      return () => listeners.delete(listener)
    },
    () => (session === id ? state : CHECKING)
  )
  const db = useDatabase()
  // Updates straight away, so a strength Workout's Hevy line moves on once its routine is sent or gone.
  const thenUpdate = async <T>(outcome: T): Promise<T> => {
    if (outcome === undefined) void updateNow(db)
    return outcome
  }
  return {
    state: current,
    connect: (apiKey: string) => connect(id, apiKey).then(thenUpdate),
    disconnect: () => disconnect(id).then(thenUpdate),
    recheck: () => checkAgain(id),
  }
}
