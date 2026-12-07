import { useSyncExternalStore } from 'react'
import { AccessibilityInfo, ActivityIndicator, View } from 'react-native'

import { Button } from './button'
import { Icon } from './icon'
import { Text } from './text'

interface EmptyStateProps {
  /** What is missing, such as "No plan yet". */
  readonly title: string
  /** What will appear here, and when. */
  readonly message: string
  /** The one action that fills the space, when the Athlete can take it. */
  readonly action?: { readonly label: string; readonly onPress: () => void }
}

/** Space for something that has not happened yet, saying what will appear. */
export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <View className="gap-3 rounded-2xl border border-dashed border-border p-4">
      <View className="gap-1">
        <Text className="font-semibold">{title}</Text>
        <Text variant="caption">{message}</Text>
      </View>
      {action === undefined ? null : (
        <Button label={action.label} onPress={action.onPress} />
      )}
    </View>
  )
}

/*
 * Whether Reduce Motion is on, read as a subscription to the system setting.
 * iOS only answers asynchronously, so the last answer is kept here and
 * every subscriber is told when it changes; until the first answer, motion
 * counts as allowed.
 */
let reduceMotion = false

function subscribeToReduceMotion(onChange: () => void): () => void {
  const update = (enabled: boolean) => {
    reduceMotion = enabled
    onChange()
  }
  void AccessibilityInfo.isReduceMotionEnabled().then(update)
  const subscription = AccessibilityInfo.addEventListener(
    'reduceMotionChanged',
    update
  )
  return () => subscription.remove()
}

/**
 * Something on its way, with words for what it is. With Reduce Motion on,
 * the spinner stands still and the words carry it.
 */
export function LoadingState({ label }: { readonly label: string }) {
  const stillness = useSyncExternalStore(
    subscribeToReduceMotion,
    () => reduceMotion
  )

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      className="min-h-11 flex-row items-center gap-3"
    >
      <ActivityIndicator
        animating={!stillness}
        hidesWhenStopped={false}
        colorClassName="accent-muted"
      />
      <Text variant="caption" className="flex-1">
        {label}
      </Text>
    </View>
  )
}

interface ErrorStateProps {
  /** What went wrong, in the Athlete's words. */
  readonly title: string
  /** What it means for them and what to do about it. */
  readonly message: string
  readonly onRetry?: () => void
  /** Another way out than trying again, such as dismissing what was refused. */
  readonly action?: { readonly label: string; readonly onPress: () => void }
}

/**
 * Something that failed, marked by an icon and words as well as its colour,
 * with what to do next.
 */
export function ErrorState({
  title,
  message,
  onRetry,
  action,
}: ErrorStateProps) {
  return (
    <View className="gap-3 rounded-2xl bg-caution-soft p-4">
      <View className="flex-row gap-2">
        <Icon
          name="caution"
          className="size-5"
          colorClassName="accent-caution"
        />
        <View className="flex-1 gap-1">
          <Text className="font-semibold">{title}</Text>
          {/* Foreground, not muted: grey text on a coloured fill is hard to read. */}
          <Text>{message}</Text>
        </View>
      </View>
      {onRetry === undefined ? null : (
        <Button label="Try again" onPress={onRetry} variant="outline" />
      )}
      {action === undefined ? null : (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant="outline"
        />
      )}
    </View>
  )
}
