import { useScrollToTop } from 'expo-router'
import { type ReactNode, useRef } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// The room under the composer, as `pb-3` and `pb-safe-or-3` below set it.
const BELOW_COMPOSER = 12

/**
 * The Coach's screens: content that scrolls, an optional bar pinned above it,
 * and the composer below it in reach of the thumb, which rides up with the
 * keyboard. A Conversation keeps its newest message in view as the answer grows.
 */
export function CoachScreen({
  children,
  header,
  bar,
  footer,
  followEnd = false,
  aboveTabs = false,
  testID,
}: {
  readonly children: ReactNode
  /** Stays in place while the content scrolls, such as the link back. */
  readonly header?: ReactNode
  /** A whole bar of its own in the header's place, as a tab's. */
  readonly bar?: ReactNode
  readonly footer: ReactNode
  /** Scrolls to the end whenever the content grows, as a Conversation does. */
  readonly followEnd?: boolean
  /** Sits above the tab bar, which keeps clear of the home indicator itself. */
  readonly aboveTabs?: boolean
  readonly testID?: string
}) {
  const scroll = useRef<ScrollViewInstance | null>(null)
  useScrollToTop(scroll)
  const { bottom } = useSafeAreaInsets()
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
          onContentSizeChange={
            followEnd
              ? () => scroll.current?.scrollToEnd({ animated: false })
              : undefined
          }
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
