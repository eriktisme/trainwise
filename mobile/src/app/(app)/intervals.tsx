import { startTransition, useActionState } from 'react'
import { Alert, View } from 'react-native'

import { formatDate } from '@/format/format'
import { type IntervalsState, useIntervals } from '@/providers/intervals'
import {
  INTERVALS_ACCESS,
  intervalsWhyNot,
} from '@/providers/intervals-settings'
import { type NotDone, whyNotChecked } from '@/providers/why-not'
import { useProviderBackLink } from '@/providers/back-link'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Screen } from '@/ui/screen'
import { CannotReachNotice } from '@/update/last-updated-line'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

type Action = 'connect' | 'disconnect' | 'recheck'

/** Whether Intervals.icu is connected, and the way to disconnect it, or connect it again. */
export default function IntervalsScreen() {
  const backLink = useProviderBackLink()
  const { state, standing, connect, disconnect, refresh } = useIntervals()
  const [outcome, act, busy] = useActionState(
    async (
      _: NotDone | undefined,
      action: Action
    ): Promise<NotDone | undefined> => {
      if (action !== 'recheck') return { connect, disconnect }[action]()
      await refresh()
      return undefined
    },
    undefined
  )

  const notDone = standing(outcome)
  const checking =
    state.status === 'checking' ||
    (state.status === 'unknown' && (busy || state.why === undefined))

  return (
    <View testID="intervals" className="flex-1 bg-background">
      <Screen title="Intervals.icu" {...backLink}>
        {state.status === 'unknown' || notDone !== undefined ? null : (
          <CannotReachNotice />
        )}
        {notDone === undefined ? null : (
          <View testID="intervals-not-done">
            <ErrorState {...intervalsWhyNot(notDone)} />
          </View>
        )}
        <Waiting
          waiting={checking}
          placeholder={
            <Placeholder label="Checking Intervals.icu">
              <View className="gap-2 rounded-xl bg-surface p-4">
                <PlaceholderBlock className="h-5 w-32" />
                <PlaceholderBlock className="h-4 w-48" />
              </View>
            </Placeholder>
          }
          longer="Intervals.icu's status is taking longer than usual. It fills in by itself."
        >
          <Connection
            state={state}
            busy={busy}
            act={(action) => startTransition(() => act(action))}
          />
        </Waiting>
        <Text variant="caption">{INTERVALS_ACCESS}</Text>
      </Screen>
    </View>
  )
}

function Connection({
  state,
  busy,
  act,
}: {
  readonly state: IntervalsState
  readonly busy: boolean
  readonly act: (action: Action) => void
}) {
  if (state.status === 'checking') return null
  // Without an answer the connection may well be fine, so offering to connect would mislead.
  if (state.status === 'unknown')
    return (
      <View testID="could-not-check">
        <ErrorState
          {...whyNotChecked(state.why ?? 'unreachable', 'Intervals.icu is')}
          onRetry={() => act('recheck')}
        />
      </View>
    )

  const connected = state.status === 'connected'
  const lost = state.status === 'lost'
  const confirmDisconnect = () =>
    Alert.alert(
      'Disconnect Intervals.icu?',
      'TrainWise stops reading your training, forgets its access, and is removed from the apps you have authorised in Intervals.icu. Your training there stays as it is.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => act('disconnect'),
        },
      ]
    )

  if (lost)
    return (
      <Card>
        <View className="gap-1">
          <Text variant="heading">Connection lost</Text>
          <Text variant="caption">
            {`Since ${formatDate(new Date(state.lostAt))}, Intervals.icu no longer lets TrainWise read your training, usually because TrainWise was removed or its access changed there. Connect again to bring in new runs and rides.`}
          </Text>
        </View>
        {busy ? (
          <LoadingState label="Waiting for Intervals.icu" />
        ) : (
          <View className="gap-3">
            <Button
              testID="connect"
              label="Connect again"
              onPress={() => act('connect')}
            />
            <Button
              testID="disconnect"
              label="Disconnect Intervals.icu"
              variant="outline"
              onPress={confirmDisconnect}
            />
          </View>
        )}
      </Card>
    )

  return (
    <Card>
      <View className="gap-1">
        <Text variant="heading">
          {connected ? 'Connected' : 'Not connected'}
        </Text>
        <Text variant="caption">
          {connected
            ? `Since ${formatDate(new Date(state.connectedAt))}`
            : 'Connect it so your runs and rides reach TrainWise and your workouts reach your watch.'}
        </Text>
      </View>
      {busy ? (
        <LoadingState label="Waiting for Intervals.icu" />
      ) : connected ? (
        <Button
          testID="disconnect"
          label="Disconnect Intervals.icu"
          variant="outline"
          onPress={confirmDisconnect}
        />
      ) : (
        <Button
          testID="connect"
          label="Connect Intervals.icu"
          onPress={() => act('connect')}
        />
      )}
    </Card>
  )
}
