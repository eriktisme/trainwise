import { useAuth } from '@clerk/expo'
import {
  Athlete,
  ConnectIntervals,
  IntervalsAuthorization,
  IntervalsConnection,
} from '@repo/contracts'
import * as WebBrowser from 'expo-web-browser'
import { useSyncExternalStore } from 'react'

import { callApi } from '@/api/client'
import { useDatabase } from '@/db/context'
import { tell } from '@/product-events/posthog'
import { updateNow } from '@/update/background'
import { type Database, onClose } from '@/db/database'

import { approvalOf, RETURN_URL } from './approval'
import { connectionCheck, type Unknown, unknownAfter } from './connection-check'
import { onForeground } from './foreground'
import { rememberConnection } from './remembered'
import { type NotDone, notFinished, notStarted } from './why-not'

type Answer =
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

/** While it is unknown, nothing is held back for it. */
export type IntervalsState = Answer | Unknown

// A slow network never keeps the app on a blank screen for longer than this.
const HOLD_MS = 4000

const check = async (): Promise<IntervalsState> => {
  const [me, intervals] = await Promise.all([
    callApi('/v1/me', Athlete),
    callApi('/v1/providers/intervals', IntervalsConnection),
  ])
  if (!intervals.ok) return unknownAfter(intervals)
  if (!me.ok) return unknownAfter(me)
  return intervals.data.status === 'not connected'
    ? { status: 'not connected', required: !me.data.synthetic }
    : intervals.data
}

const connection = connectionCheck<Answer>({
  checking: { status: 'checking' },
  ask: check,
  holdMs: HOLD_MS,
})
onForeground(() => void connection.refresh())

/** Asks again what TrainWise could not say before, now that it answers. */
export const intervalsReached = connection.reached

const connect = async (sessionId: string): Promise<NotDone | undefined> => {
  const authorization = await callApi(
    '/v1/providers/intervals/authorize',
    IntervalsAuthorization,
    { method: 'POST' }
  )
  if (!authorization.ok) return notStarted(authorization)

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
  if (!connected.ok) return notFinished(connected)
  if (connected.data.status !== 'connected') return 'failed'
  tell('connected_intervals')
  connection.settle(sessionId, {
    status: 'connected',
    connectedAt: connected.data.connectedAt,
  })
  return undefined
}

const disconnect = async (sessionId: string): Promise<NotDone | undefined> => {
  const disconnected = await callApi(
    '/v1/providers/intervals',
    IntervalsConnection,
    { method: 'DELETE' }
  )
  if (!disconnected.ok) return notFinished(disconnected)
  // Whether they must connect again depends on more than this answer.
  connection.settle(sessionId, { status: 'unknown' })
  await connection.refresh()
  return undefined
}

/** Keeps each answer in the phone's database until it closes, so Home can say the last one with no signal. */
export const rememberIntervals = (db: Database): void => {
  const remember = () => {
    const { status } = connection.current(connection.session() ?? '')
    if (
      status === 'connected' ||
      status === 'lost' ||
      status === 'not connected'
    )
      rememberConnection(db, status)
  }
  remember()
  onClose(db, connection.subscribe(remember))
}

/** The Athlete's Connection to Intervals.icu; each action answers why it failed, or nothing. */
export const useIntervals = () => {
  const { sessionId } = useAuth()
  const id = sessionId ?? ''
  const current = useSyncExternalStore(
    (listener) => {
      const unsubscribe = connection.subscribe(listener)
      connection.start(id)
      return unsubscribe
    },
    () => connection.current(id)
  )
  const inDoubt = useSyncExternalStore(connection.subscribe, connection.inDoubt)
  const db = useDatabase()
  // Updates straight away, so the Import's progress shows as soon as it starts, and goes once disconnected.
  const thenUpdate = async (
    outcome: NotDone | undefined
  ): Promise<NotDone | undefined> => {
    if (outcome === 'unsure') connection.doubt()
    // An unsure one too: the Update is tried until TrainWise answers, which asks for the Connection again.
    if (outcome === undefined || outcome === 'unsure') void updateNow(db)
    return outcome
  }
  return {
    state: current,
    /** What still stands of why an action did not work: once TrainWise has said how the Connection is, nothing is unsure. */
    standing: (outcome: NotDone | undefined): NotDone | undefined =>
      outcome === 'unsure' && !inDoubt ? undefined : outcome,
    connect: () => connect(id).then(thenUpdate),
    disconnect: () => disconnect(id).then(thenUpdate),
    /** Asks again without losing what is known, as pulling Home down does. */
    refresh: connection.refresh,
  }
}
