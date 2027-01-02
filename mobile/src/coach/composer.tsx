import { COACH_MESSAGE_LIMIT } from '@repo/contracts'
import { useActionState } from 'react'
import {
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'

import { CANNOT_REACH } from '@/api/no-answer'
import { Icon } from '@/ui/icon'
import { lineHeight } from '@/ui/layout'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { type CoachStatus, resumeDay } from './limit'

/** What the empty field says while nothing can be asked, and in one word or two at the accessibility text sizes. */
const HELD: Partial<
  Record<CoachStatus['kind'], { readonly long: string; readonly short: string }>
> = {
  off: { long: 'Turn the Coach on to ask', short: 'Coach off' },
  ended: { long: 'Subscribe to ask', short: 'Ended' },
}

const keep = (_: string, text: string) => text

/** What takes the composer's place when the Coach cannot answer, so nothing is ever kept as if sent. */
function Unavailable({
  status,
}: {
  readonly status: Exclude<CoachStatus, { kind: 'ready' | 'off' | 'ended' }>
}) {
  const offline = status.kind === 'offline'
  const { height } = useWindowDimensions()
  const notice = (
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
            ? status.why === 'unreachable'
              ? CANNOT_REACH
              : 'The Coach needs a connection to answer.'
            : `The Coach answers again on ${resumeDay(status.until)}.`}
        </Text>
        <Text variant="caption">
          {offline
            ? status.why === 'unreachable'
              ? 'Ask once it can. Your conversations and changes waiting still open.'
              : 'Nothing is sent until then. Your conversations and changes waiting still open.'
            : 'It has reached this month’s limit. Your plan, changes waiting and Something hurts work as usual.'}
        </Text>
      </View>
    </View>
  )
  // Pinned, so at the largest text sizes it scrolls in its own third of the screen rather than covering Something hurts.
  return (
    <ScrollView style={{ maxHeight: height / 3 }} className="grow-0">
      {notice}
    </ScrollView>
  )
}

/** The lines the box grows to before it scrolls, fewer at the accessibility text sizes, so it leaves the Conversation in view. */
const MOST_LINES = 5
const MOST_LINES_STACKED = 2
// Inter's own line at the body size, 1.21 times it, since a line height set on a field draws its text low on iOS; and `pt-3` above it.
const LINE = 15 * 1.21
const ABOVE_TEXT = 12

/**
 * Where the Athlete writes to the Coach, in reach of the thumb. At rest it is
 * one pill with Send inside; once there is text the words take the box's full
 * width and Send sits on its own row below them, growing a line at a time
 * until it scrolls. Send fills only once there is something to send, so a
 * filled button elsewhere stays the one next step. While the Coach answers,
 * Stop takes Send's place. With no signal, or past
 * this month's limit, it says so in its place rather than keeping a message
 * as if sent.
 */
export function Composer({
  status,
  onStop,
  onSend,
}: {
  readonly status: CoachStatus
  /** Stops the answer being written; only while there is one, since one message is answered at a time. */
  readonly onStop?: () => unknown
  readonly onSend: (text: string) => unknown
}) {
  const { fontScale } = useWindowDimensions()
  const [text, setText] = useActionState(keep, '')
  if (status.kind === 'offline' || status.kind === 'paused')
    return <Unavailable status={status} />
  const held = HELD[status.kind]
  const empty = text === ''
  const busy = onStop !== undefined
  const ready = held === undefined && text.trim() !== '' && !busy
  const send = () => {
    if (!ready) return
    setText('')
    onSend(text.trim())
  }
  return (
    <View className="gap-1.5">
      {/* One tree in both shapes, so the field keeps its focus and keyboard as the first letter opens the box. Only Send moves: React Native kept the open layout after sending when the field switched between flex-1 in a wrapping row and full width. */}
      <View className="rounded-3xl border border-border bg-surface">
        <Stacking>
          {(stacked) => (
            <TextInput
              testID="coach-composer"
              accessibilityLabel="Ask the Coach"
              // A placeholder keeps to one line, so at the accessibility text sizes it is the one word that fits.
              placeholder={
                stacked
                  ? (held?.short ?? 'Ask')
                  : (held?.long ?? 'Ask the Coach')
              }
              editable={held === undefined}
              multiline
              maxLength={COACH_MESSAGE_LIMIT}
              // Set at once, not in a transition: iOS grows the box only from its value, and a value that lags the keyboard drops letters.
              value={text}
              onChangeText={setText}
              style={{
                maxHeight:
                  Math.ceil(
                    (stacked ? MOST_LINES_STACKED : MOST_LINES) *
                      lineHeight(LINE, fontScale)
                  ) + ABOVE_TEXT,
              }}
              className={`font-sans text-(length:--text-base) text-foreground ${empty ? 'py-[13px] pr-12 pl-4' : 'px-4 pt-3 pb-0'}`}
              placeholderTextColorClassName="accent-muted"
              cursorColorClassName="accent-accent"
              selectionColorClassName="accent-accent"
            />
          )}
        </Stacking>
        <Pressable
          testID={busy ? 'coach-stop' : 'coach-send'}
          accessibilityRole="button"
          accessibilityLabel={busy ? 'Stop the answer' : 'Send'}
          accessibilityState={{ disabled: !busy && !ready }}
          disabled={!busy && !ready}
          onPress={busy ? onStop : send}
          className={`w-11 items-center justify-center active:opacity-70 ${empty ? 'absolute inset-y-0 right-0' : 'h-11 self-end'}`}
        >
          <View
            className={`size-8 items-center justify-center rounded-full ${ready || busy ? 'bg-accent' : 'bg-border'}`}
          >
            {/* The button keeps its size, so its arrow grows only a little inside it. */}
            <Icon
              name={busy ? 'stop' : 'send'}
              size={18}
              most={1.2}
              colorClassName={
                ready || busy ? 'accent-accent-foreground' : 'accent-muted'
              }
            />
          </View>
        </Pressable>
      </View>
      {busy ? (
        <Text variant="caption">
          You can ask again once this answer is done, or stop it.
        </Text>
      ) : null}
    </View>
  )
}
