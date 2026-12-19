import { useSyncExternalStore } from 'react'
import { AccessibilityInfo, Pressable, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { fadeIn, useReduceMotion } from './motion'
import { Text } from './text'

/*
 * A note at the foot of the screen that a change was made, with Undo, for a
 * few seconds. The one exception to confirming in place: a change made by
 * hand, such as a Workout dragged to another day, applies at once from a
 * list or a sheet that is already gone, so there is no place left to
 * confirm it in, and taking it back must stay one tap away.
 */
export interface Toast {
  readonly message: string
  /** Absent for a change that is itself a taking back. */
  readonly onUndo?: () => void
  /** Runs once the note goes without Undo. */
  readonly onExpire?: () => void
}

// Long enough to read a line and reach Undo; longer with VoiceOver, which reads it out first.
const SHOWN_MS = 6000
const SPOKEN_MS = 12_000

let shown: (Toast & { readonly key: number }) | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let keys = 0
const listeners = new Set<() => void>()
const changed = () => {
  for (const listener of listeners) listener()
}

const clear = () => {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  shown = undefined
  changed()
}

/** Shows the note, putting away one already shown as if it had expired. */
export const showToast = (toast: Toast): void => {
  const before = shown
  clear()
  before?.onExpire?.()
  keys += 1
  shown = { ...toast, key: keys }
  changed()
  AccessibilityInfo.announceForAccessibility(
    toast.onUndo === undefined
      ? toast.message
      : `${toast.message} Undo is available.`
  )
  void AccessibilityInfo.isScreenReaderEnabled().then((reading) => {
    const now = shown
    if (now?.key !== keys) return
    timer = setTimeout(
      () => {
        clear()
        now.onExpire?.()
      },
      reading ? SPOKEN_MS : SHOWN_MS
    )
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The note, over every screen, above the tab bar. */
export function ToastHost({ bottom }: { readonly bottom: number }) {
  const toast = useSyncExternalStore(subscribe, () => shown)
  const still = useReduceMotion()
  if (toast === undefined) return null
  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 px-4"
      style={{ bottom }}
    >
      <Animated.View
        key={toast.key}
        testID="toast"
        style={fadeIn(still)}
        className="min-h-12 flex-row items-center gap-3 rounded-xl bg-foreground py-1.5 pl-4 pr-1.5"
      >
        <Text
          accessibilityLiveRegion="polite"
          className="flex-1 py-1.5 text-background"
        >
          {toast.message}
        </Text>
        {toast.onUndo === undefined ? null : (
          <Pressable
            testID="toast-undo"
            accessibilityRole="button"
            accessibilityLabel="Undo"
            accessibilityHint="Puts it back as it was"
            onPress={() => {
              clear()
              toast.onUndo?.()
            }}
            className="min-h-11 min-w-11 items-center justify-center rounded-lg px-3 active:opacity-70"
          >
            <Text className="font-semibold text-accent-soft">Undo</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  )
}
