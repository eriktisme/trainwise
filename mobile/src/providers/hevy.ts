import { useAuth } from '@clerk/expo'
import { ConnectHevy, HevyAuthorization, HevyConnection } from '@repo/contracts'
import * as WebBrowser from 'expo-web-browser'
import { useSyncExternalStore } from 'react'

import { callApi } from '@/api/client'
import { useDatabase } from '@/db/context'
import { updateNow } from '@/update/background'

import { approvalOf, HEVY_RETURN_URL } from './approval'
import { connectionCheck, type Unknown, unknownAfter } from './connection-check'
import { onForeground } from './foreground'
import { type NotDone, notFinished, notStarted } from './why-not'

type Answer =
  | { readonly status: 'checking' }
  | { readonly status: 'connected'; readonly connectedAt: string }
  /** Hevy stopped accepting TrainWise's access, such as after the Athlete removed it there. */
  | {
      readonly status: 'lost'
      readonly connectedAt: string
      readonly lostAt: string
    }
  | { readonly status: 'not connected' }

export type HevyState = Answer | Unknown

const CHECKING: Answer = { status: 'checking' }

const connection = connectionCheck<Answer>({
  checking: CHECKING,
  ask: async () => {
    const answer = await callApi('/v1/providers/hevy', HevyConnection)
    return answer.ok ? answer.data : unknownAfter(answer)
  },
})
onForeground(() => void connection.refresh())

/** Asks again what TrainWise could not say before, now that it answers. */
export const hevyReached = connection.reached

const checkAgain = async (sessionId: string): Promise<undefined> => {
  connection.settle(sessionId, CHECKING)
  await connection.refresh()
  return undefined
}

// As with Intervals.icu: Hevy's sign-in sheet, then the API exchanges the code, so the client secret never reaches the phone.
const connect = async (sessionId: string): Promise<NotDone | undefined> => {
  const authorization = await callApi(
    '/v1/providers/hevy/authorize',
    HevyAuthorization,
    { method: 'POST' }
  )
  if (!authorization.ok) return notStarted(authorization)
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
  if (!connected.ok) return notFinished(connected)
  if (connected.data.status !== 'connected') return 'failed'
  connection.settle(sessionId, connected.data)
  return undefined
}

const disconnect = async (sessionId: string): Promise<NotDone | undefined> => {
  const disconnected = await callApi('/v1/providers/hevy', HevyConnection, {
    method: 'DELETE',
  })
  if (!disconnected.ok) return notFinished(disconnected)
  connection.settle(sessionId, disconnected.data)
  return undefined
}

/** The Athlete's Connection to Hevy; each action answers why it failed, or nothing. */
export const useHevy = () => {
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
  // Updates straight away, so a strength Workout's Hevy line moves on once its routine is sent or gone.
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
    recheck: () => checkAgain(id),
  }
}
