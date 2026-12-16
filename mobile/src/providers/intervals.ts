import { useAuth } from '@clerk/expo'
import {
  Athlete,
  ConnectIntervals,
  IntervalsAuthorization,
  IntervalsConnection,
} from '@repo/contracts'
import * as WebBrowser from 'expo-web-browser'
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { callApi } from '@/api/client'
import { useDatabase } from '@/db/context'
import { tell } from '@/product-events/posthog'
import { updateNow } from '@/update/background'
import { type Database, onClose } from '@/db/database'

import { approvalOf, type NotConnected, RETURN_URL } from './approval'
import { afterRefresh, cameBack } from './refresh'
import { rememberConnection } from './remembered'

export type IntervalsState =
  | { readonly status: 'checking' }
  | { readonly status: 'connected'; readonly connectedAt: string }
  /** Intervals.icu stopped accepting TrainWise's access; nothing new arrives until they connect again. */
  | {
      readonly status: 'lost'
      readonly connectedAt: string
      readonly lostAt: string
    }
  /** `required` is false for a Synthetic Athlete, whose training is made up. */
  | { readonly status: 'not connected'; readonly required: boolean }
  /** No answer, such as with no signal: nothing is held back for it. */
  | { readonly status: 'unknown' }

const CHECKING: IntervalsState = { status: 'checking' }
const UNKNOWN: IntervalsState = { status: 'unknown' }
// A slow network never keeps the app on a blank screen for longer than this.
const CHECK_TIMEOUT_MS = 4000

// Kept outside React, asked once per session, so every screen agrees on it.
let session: string | undefined
let state: IntervalsState = CHECKING
const listeners = new Set<() => void>()
// Moves on with every answer settled, so a refresh can tell an action overtook it.
let generation = 0

const settle = (sessionId: string, next: IntervalsState) => {
  if (sessionId !== session) return
  generation += 1
  state = next
  for (const listener of listeners) listener()
}

const check = async (): Promise<IntervalsState> => {
  const [me, connection] = await Promise.all([
    callApi('/v1/me', Athlete),
    callApi('/v1/providers/intervals', IntervalsConnection),
  ])
  if (!me.ok || !connection.ok) return UNKNOWN
  return connection.data.status === 'not connected'
    ? { status: 'not connected', required: !me.data.synthetic }
    : connection.data
}

const checkInTime = (): Promise<IntervalsState> =>
  Promise.race([
    check(),
    new Promise<IntervalsState>((resolve) =>
      setTimeout(() => resolve(UNKNOWN), CHECK_TIMEOUT_MS)
    ),
  ])

// Keeps the last answer meanwhile, so the gate never blanks the screens out.
const checkAgain = async (sessionId: string): Promise<undefined> => {
  if (sessionId !== session) return undefined
  settle(sessionId, await checkInTime())
  return undefined
}

// Asks again quietly, so a lost Connection shows without a known one turning into Could not check.
const refreshQuietly = async (sessionId: string): Promise<void> => {
  if (sessionId !== session) return
  const startedAt = generation
  const next = afterRefresh(
    state,
    await checkInTime(),
    generation !== startedAt
  )
  if (next !== undefined) settle(sessionId, next)
}

// Intervals.icu may have stopped accepting TrainWise while the app was away, and an unanswered check may now get through.
let watchingForeground = false
const recheckOnForeground = () => {
  if (watchingForeground) return
  watchingForeground = true
  let previous = AppState.currentState
  AppState.addEventListener('change', (next) => {
    if (cameBack(previous, next) && session !== undefined)
      void refreshQuietly(session)
    previous = next
  })
}

const startChecking = (sessionId: string) => {
  recheckOnForeground()
  if (session === sessionId) return
  session = sessionId
  state = CHECKING
  void checkInTime().then((next) => settle(sessionId, next))
}

const connect = async (
  sessionId: string
): Promise<NotConnected | undefined> => {
  const authorization = await callApi(
    '/v1/providers/intervals/authorize',
    IntervalsAuthorization,
    { method: 'POST' }
  )
  if (!authorization.ok) return 'failed'

  const approval = approvalOf(
    await WebBrowser.openAuthSessionAsync(
      authorization.data.authorizeUrl,
      RETURN_URL
    )
  )
  if (approval.outcome !== 'approved') return approval.outcome

  const connected = await callApi(
    '/v1/providers/intervals',
    IntervalsConnection,
    {
      method: 'PUT',
      body: ConnectIntervals.parse({
        code: approval.code,
        state: approval.state,
      }),
    }
  )
  if (!connected.ok || connected.data.status !== 'connected') return 'failed'
  tell('connected_intervals')
  settle(sessionId, {
    status: 'connected',
    connectedAt: connected.data.connectedAt,
  })
  return undefined
}

const disconnect = async (sessionId: string): Promise<'failed' | undefined> => {
  const disconnected = await callApi(
    '/v1/providers/intervals',
    IntervalsConnection,
    { method: 'DELETE' }
  )
  if (!disconnected.ok) return 'failed'
  settle(sessionId, await checkInTime())
  return undefined
}

/** Keeps each answer in the phone's database until it closes, so Home can say the last one with no signal. */
export const rememberIntervals = (db: Database): void => {
  const remember = () => {
    if (
      state.status === 'connected' ||
      state.status === 'lost' ||
      state.status === 'not connected'
    )
      rememberConnection(db, state.status)
  }
  remember()
  listeners.add(remember)
  onClose(db, () => listeners.delete(remember))
}

/** The Athlete's Connection to Intervals.icu; each action answers why it failed, or nothing. */
export const useIntervals = () => {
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
  // Updates straight away, so the Import's progress shows as soon as it starts, and goes once disconnected.
  const thenUpdate = async <T>(outcome: T): Promise<T> => {
    if (outcome === undefined) void updateNow(db)
    return outcome
  }
  return {
    state: current,
    connect: () => connect(id).then(thenUpdate),
    disconnect: () => disconnect(id).then(thenUpdate),
    recheck: () => checkAgain(id),
    /** Asks again without losing what is known, as pulling Home down does. */
    refresh: () => refreshQuietly(id),
  }
}
