import { useAuth } from '@clerk/expo'
import { ConnectHevy, HevyAuthorization, HevyConnection } from '@repo/contracts'
import * as WebBrowser from 'expo-web-browser'
import { useSyncExternalStore } from 'react'

import { callApi } from '@/api/client'
import { useDatabase } from '@/db/context'
import { updateNow } from '@/update/background'

import { approvalOf, HEVY_RETURN_URL, type NotConnected } from './approval'

export type HevyState =
  | { readonly status: 'checking' }
  | { readonly status: 'connected'; readonly connectedAt: string }
  /** Hevy stopped accepting TrainWise's access, such as after the Athlete removed it there. */
  | {
      readonly status: 'lost'
      readonly connectedAt: string
      readonly lostAt: string
    }
  | { readonly status: 'not connected' }
  /** No answer, such as with no signal. */
  | { readonly status: 'unknown' }

/** Why connecting did not work: the Athlete closed Hevy or said no, or TrainWise or Hevy did not answer. */
export type HevyNotConnected = NotConnected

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

// As with Intervals.icu: Hevy's sign-in sheet, then the API exchanges the code, so the client secret never reaches the phone.
const connect = async (
  sessionId: string
): Promise<HevyNotConnected | undefined> => {
  const authorization = await callApi(
    '/v1/providers/hevy/authorize',
    HevyAuthorization,
    { method: 'POST' }
  )
  if (!authorization.ok) return 'failed'
  const approval = approvalOf(
    await WebBrowser.openAuthSessionAsync(
      authorization.data.authorizeUrl,
      HEVY_RETURN_URL
    )
  )
  if (approval.outcome !== 'approved') return approval.outcome
  const connected = await callApi('/v1/providers/hevy', HevyConnection, {
    method: 'PUT',
    body: ConnectHevy.parse({ code: approval.code, state: approval.state }),
  })
  if (!connected.ok || connected.data.status !== 'connected') return 'failed'
  settle(sessionId, connected.data)
  return undefined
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
    connect: () => connect(id).then(thenUpdate),
    disconnect: () => disconnect(id).then(thenUpdate),
    recheck: () => checkAgain(id),
  }
}
