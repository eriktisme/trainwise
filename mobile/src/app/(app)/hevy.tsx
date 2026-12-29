import { type ReactNode, startTransition, useActionState } from 'react'
import { Alert, View } from 'react-native'

import { formatDate } from '@/format/format'
import { type HevyState, useHevy } from '@/providers/hevy'
import { useProviderBackLink } from '@/providers/back-link'
import { HEVY_ACCESS, hevyWhyNot } from '@/providers/hevy-settings'
import { type NotDone, whyNotChecked } from '@/providers/why-not'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { useSavedConfirmation } from '@/ui/saved'
import { Screen } from '@/ui/screen'
import { CannotReachNotice } from '@/update/last-updated-line'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'

const keep = (_: NotDone | undefined, next: NotDone | undefined) => next

/** Whether Hevy is connected, the way to connect it through Hevy's own sign-in, and to disconnect it. */
export default function HevyScreen() {
  const backLink = useProviderBackLink()
  const { state, standing, connect, disconnect, recheck } = useHevy()
  const [outcome, show] = useActionState(keep, undefined)
  const { confirm, mark } = useSavedConfirmation()
  const send = async () => {
    const next = await connect()
    startTransition(() => show(next))
    if (next === undefined) confirm()
  }
  // An action rather than a Button's promise, since the Alert's own button sends it.
  const [notLeft, leave, leaving] = useActionState<NotDone | undefined>(
    () => disconnect(),
    undefined
  )
  const notDone = standing(outcome ?? notLeft)
  const confirmDisconnect = () =>
    Alert.alert(
      'Disconnect Hevy?',
      'TrainWise empties its routines and forgets its access. Your workouts in Hevy stay as they are.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => startTransition(leave),
        },
      ]
    )

  return (
    <View testID="hevy" className="flex-1 bg-background">
      <Screen title="Hevy" {...backLink}>
        {state.status === 'unknown' || notDone !== undefined ? null : (
          <CannotReachNotice />
        )}
        {notDone === undefined ? null : (
          <View testID="hevy-not-done">
            <ErrorState {...hevyWhyNot(notDone)} />
          </View>
        )}
        <Waiting
          waiting={state.status === 'checking'}
          placeholder={
            <Placeholder label="Checking Hevy">
              <View className="gap-2 rounded-xl bg-surface p-4">
                <PlaceholderBlock className="h-5 w-32" />
                <PlaceholderBlock className="h-4 w-48" />
              </View>
            </Placeholder>
          }
          longer="Hevy's status is taking longer than usual. It fills in by itself."
        >
          <Connection
            state={state}
            leaving={leaving}
            saved={mark}
            send={send}
            disconnect={confirmDisconnect}
            recheck={recheck}
          />
        </Waiting>
        <Text variant="caption">{HEVY_ACCESS}</Text>
      </Screen>
    </View>
  )
}

function Connection({
  state,
  leaving,
  saved,
  send,
  disconnect,
  recheck,
}: {
  readonly state: HevyState
  readonly leaving: boolean
  readonly saved: ReactNode
  readonly send: () => Promise<void>
  readonly disconnect: () => void
  readonly recheck: () => Promise<undefined>
}) {
  if (state.status === 'checking') return null
  if (leaving)
    return <LoadingState label="Emptying your TrainWise routines in Hevy" />
  if (state.status === 'unknown')
    return (
      <View testID="could-not-check">
        <ErrorState
          {...whyNotChecked(state.why ?? 'unreachable', 'Hevy is')}
          onRetry={() => void recheck()}
        />
      </View>
    )

  if (state.status === 'connected')
    return (
      <Card>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <Text variant="heading">Connected</Text>
            <Text variant="caption">
              {`Since ${formatDate(new Date(state.connectedAt))}`}
            </Text>
          </View>
          {saved}
        </View>
        <Button
          testID="disconnect-hevy"
          label="Disconnect Hevy"
          variant="outline"
          onPress={disconnect}
        />
      </Card>
    )

  const lost = state.status === 'lost'
  return (
    <Card>
      <View className="gap-1">
        <Text variant="heading">
          {lost ? 'Connection lost' : 'Not connected'}
        </Text>
        <Text variant="caption">
          {lost
            ? `Since ${formatDate(new Date(state.lostAt))}, Hevy no longer lets TrainWise in, usually because it was removed there. Connect again to keep your strength sessions in Hevy.`
            : 'Connect it so your strength sessions reach Hevy and the workouts you finish there reach TrainWise. Hevy asks you to sign in and allow it.'}
        </Text>
      </View>
      <Button
        testID="connect-hevy"
        label={lost ? 'Connect again' : 'Connect Hevy'}
        onPress={send}
      />
      {lost ? (
        <Button
          testID="disconnect-hevy"
          label="Disconnect Hevy"
          variant="outline"
          onPress={disconnect}
        />
      ) : null}
    </Card>
  )
}
