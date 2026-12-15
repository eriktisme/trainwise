import { type ReactNode, startTransition, useActionState, useRef } from 'react'
import { Alert, View } from 'react-native'

import { formatDate } from '@/format/format'
import {
  type HevyNotConnected,
  type HevyState,
  useHevy,
} from '@/providers/hevy'
import { useProviderBackLink } from '@/providers/back-link'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { useSavedConfirmation } from '@/ui/saved'
import { Screen } from '@/ui/screen'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'
import { TextField } from '@/ui/text-field'
import { Waiting } from '@/ui/waiting'

/** Exactly what TrainWise does in Hevy, said once on the screen that connects it. */
const HEVY_ACCESS =
  'TrainWise puts your next two strength sessions in a TrainWise folder of routines, keeps them up to date, and reads back the workouts you finish.'

const keep = (
  _: HevyNotConnected | undefined,
  next: HevyNotConnected | undefined
) => next

/** Whether Hevy is connected, the API key that connects it, and the way to disconnect it. */
export default function HevyScreen() {
  const backLink = useProviderBackLink()
  const { state, connect, disconnect, recheck } = useHevy()
  const [outcome, show] = useActionState(keep, undefined)
  const { confirm, mark } = useSavedConfirmation()
  const key = useRef('')

  const send = async () => {
    const next = await connect(key.current)
    startTransition(() => show(next))
    if (next === undefined) confirm()
  }
  // An action rather than a Button's promise, since the Alert's own button sends it.
  const [disconnectFailed, leave, leaving] = useActionState(
    async () => (await disconnect()) !== undefined,
    false
  )
  const confirmDisconnect = () =>
    Alert.alert(
      'Disconnect Hevy?',
      'TrainWise empties its routines and forgets your key. Delete the key in Hevy too. Your workouts there stay as they are.',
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
        {outcome === 'failed' || disconnectFailed ? (
          <ErrorState
            title="Hevy did not answer"
            message="Nothing changed. This is usually brief, so try again in a minute."
          />
        ) : null}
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
            refused={outcome === 'refused'}
            saved={mark}
            onKey={(text) => {
              key.current = text
            }}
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
  refused,
  saved,
  onKey,
  send,
  disconnect,
  recheck,
}: {
  readonly state: HevyState
  readonly leaving: boolean
  readonly refused: boolean
  readonly saved: ReactNode
  readonly onKey: (text: string) => void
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
          title="Could not check"
          message="TrainWise could not reach its server to see whether Hevy is connected. Nothing has changed."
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
            ? `Since ${formatDate(new Date(state.lostAt))}, Hevy no longer accepts your key, usually because it was deleted there. Paste a new one to keep your strength sessions in Hevy.`
            : 'Connect it so your strength sessions reach Hevy and the workouts you finish there reach TrainWise.'}
        </Text>
      </View>
      <TextField
        testID="hevy-key"
        label="API key"
        defaultValue=""
        onChangeText={onKey}
        hint="In Hevy, open Settings, then Developer, and copy your API key."
        problem={
          refused
            ? 'Hevy did not accept this key. Copy it again from Hevy.'
            : undefined
        }
      />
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
