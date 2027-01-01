import { useScrollToTop } from 'expo-router'
import { type ReactNode, type RefObject, useRef } from 'react'
import {
  type HostInstance,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// How much of a long question stays above its answer, so the answer's start is always on screen.
const QUESTION_KEPT = 120

// The room under the composer, as `pb-3` and `pb-safe-or-3` below set it.
const BELOW_COMPOSER = 12

/** The newest message of a Conversation and its answer. */
export interface Newest {
  readonly id: string
  readonly answering: boolean
  /** Starts at its top when longer than the screen; otherwise its end stays in view as it grows. */
  readonly fromTop: boolean
  readonly turn: RefObject<HostInstance | null>
  /** The question at the top of `turn`. */
  readonly question: RefObject<HostInstance | null>
}

/**
 * The Coach's screens: content that scrolls, an optional bar pinned above it,
 * and the composer below it in reach of the thumb, which rides up with the
 * keyboard. A Conversation keeps its newest message in view while the Coach
 * answers, and an answer longer than the screen starts at its top unless it
 * waits for the Athlete.
 */
export function CoachScreen({
  children,
  header,
  bar,
  footer,
  newest,
  aboveTabs = false,
  testID,
}: {
  readonly children: ReactNode
  /** Stays in place while the content scrolls, such as the link back. */
  readonly header?: ReactNode
  /** A whole bar of its own in the header's place, as a tab's. */
  readonly bar?: ReactNode
  readonly footer: ReactNode
  /** What a Conversation keeps in view. */
  readonly newest?: Newest
  /** Sits above the tab bar, which keeps clear of the home indicator itself. */
  readonly aboveTabs?: boolean
  readonly testID?: string
}) {
  const scroll = useRef<ScrollViewInstance | null>(null)
  useScrollToTop(scroll)
  const { bottom } = useSafeAreaInsets()
  // The settled message already shown, so what changes under it later, such as a draft answered, leaves the reader where they are.
  const shown = useRef<string | null>(null)
  const showNewest = () => {
    const turn = newest?.turn.current
    if (newest === undefined || turn == null) return
    if (!newest.fromTop) {
      scroll.current?.scrollToEnd({ animated: false })
      return
    }
    if (shown.current === newest.id && !newest.answering) return
    shown.current = newest.answering ? null : newest.id
    const hidden = Math.max(
      (newest.question.current?.offsetHeight ?? 0) - QUESTION_KEPT,
      0
    )
    const y = turn.offsetTop + hidden
    // Stops at the end by itself, so a short answer sits just above the composer.
    scroll.current?.scrollTo({ y, animated: false })
  }
  return (
    <View testID={testID} className="flex-1 bg-background pt-safe">
      {bar}
      {header === undefined ? null : (
        <View className="border-b border-sheet-border bg-background px-4">
          {header}
        </View>
      )}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // The keyboard covers the home indicator, so its room under the composer goes while the keyboard is up.
        keyboardVerticalOffset={
          aboveTabs ? 0 : -Math.max(bottom - BELOW_COMPOSER, 0)
        }
        className="flex-1"
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={showNewest}
          contentContainerClassName="gap-4 px-4 pt-2 pb-6"
        >
          {children}
        </ScrollView>
        <View
          className={`border-t border-sheet-border bg-sheet px-4 pt-3 ${aboveTabs ? 'pb-3' : 'pb-safe-or-3'}`}
        >
          {footer}
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}
