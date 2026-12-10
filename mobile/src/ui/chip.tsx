import { Pressable } from 'react-native'

import { Text } from './text'

interface ChipProps {
  readonly label: string
  readonly onPress: () => unknown
  /** Shown but not tappable, such as a topic the Coach cannot answer offline. */
  readonly disabled?: boolean
  readonly testID?: string
}

/**
 * A short choice that acts at once, such as a topic to ask the Coach about,
 * sitting in a wrapping row with others. Outlined, so a filled button stays
 * the one next step on the screen.
 */
export function Chip({ label, onPress, disabled = false, testID }: ChipProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-11 justify-center rounded-full border border-border px-3.5 py-2 active:opacity-70"
    >
      <Text
        className={`text-md font-medium ${disabled ? 'text-muted' : 'text-foreground'}`}
      >
        {label}
      </Text>
    </Pressable>
  )
}
