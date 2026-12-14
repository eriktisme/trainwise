import { COACH_MESSAGE_LIMIT } from '@repo/contracts'
import { startTransition, useActionState, useRef } from 'react'
import {
  Pressable,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native'

import { formatLongDay } from '@/format/format'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import type { CoachStatus } from './status'

const keep = (_: string, text: string) => text

/** The day the Coach answers again, such as "Friday 1 January". */
const resumeDay = (until: string) =>
  formatLongDay(new Date(`${until}T00:00:00`))

/** What takes the composer's place when the Coach cannot answer, so nothing is ever kept as if sent. */
function Unavailable({
  status,
}: {
  readonly status: Exclude<CoachStatus, { kind: 'ready' }>
}) {
  const offline = status.kind === 'offline'
  return (
    <View
      testID={offline ? 'coach-offline' : 'coach-paused'}
      accessible
      accessibilityRole="text"
      className="flex-row items-start gap-2.5 py-1"
    >
      <Icon
        name={offline ? 'offline' : 'clock'}
        size={20}
        line={20}
        colorClassName="accent-muted"
      />
      <View className="flex-1 gap-0.5">
        <Text className="text-md font-medium">
          {offline
            ? 'The Coach needs a connection to answer.'
            : `The Coach answers again on ${resumeDay(status.until)}.`}
        </Text>
        <Text variant="caption">
          {offline
            ? 'Nothing is sent until then. Your conversations and changes waiting still open.'
            : 'It has reached this month’s limit. Your plan, changes waiting and Something hurts work as usual.'}
        </Text>
      </View>
    </View>
  )
}

/**
 * Where the Athlete writes to the Coach, in reach of the thumb. Send fills
 * only once there is something to send, so a filled button elsewhere stays
 * the one next step. With no signal, or past this month's limit, it says so
 * in its place rather than keeping a message as if sent.
 */
export function Composer({
  status,
  busy = false,
  onSend,
}: {
  readonly status: CoachStatus
  /** While the Coach answers the last message, so one message is answered at a time. */
  readonly busy?: boolean
  readonly onSend: (text: string) => unknown
}) {
  const input = useRef<TextInputInstance | null>(null)
  const [text, setText] = useActionState(keep, '')
  if (status.kind !== 'ready') return <Unavailable status={status} />
  const ready = text.trim() !== '' && !busy
  const send = () => {
    if (!ready) return
    input.current?.clear()
    startTransition(() => setText(''))
    onSend(text.trim())
  }
  return (
    <View className="gap-1.5">
      <View className="flex-row items-end gap-2">
        <Stacking>
          {(stacked) => (
            <TextInput
              ref={input}
              testID="coach-composer"
              accessibilityLabel="Ask the Coach"
              // A placeholder keeps to one line, so at the accessibility text sizes it is the one word that fits.
              placeholder={stacked ? 'Ask' : 'Ask the Coach'}
              multiline
              maxLength={COACH_MESSAGE_LIMIT}
              onChangeText={(next) => startTransition(() => setText(next))}
              className="max-h-32 min-h-11 flex-1 rounded-lg border border-border bg-surface px-3 py-2.5 font-sans text-(length:--text-base) text-foreground"
              placeholderTextColorClassName="accent-muted"
            />
          )}
        </Stacking>
        <Pressable
          testID="coach-send"
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={send}
          className={`size-11 items-center justify-center rounded-full active:opacity-70 ${ready ? 'bg-accent' : 'bg-surface'}`}
        >
          {/* The button keeps its size, so its arrow grows only a little inside it. */}
          <Icon
            name="send"
            size={20}
            most={1.2}
            colorClassName={ready ? 'accent-accent-foreground' : 'accent-muted'}
          />
        </Pressable>
      </View>
      {busy ? (
        <Text variant="caption">
          You can ask again once this answer is done.
        </Text>
      ) : null}
    </View>
  )
}
