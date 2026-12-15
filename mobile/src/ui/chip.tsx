import { Pressable } from 'react-native'

import { Text } from './text'

interface ChipProps {
  readonly label: string
  readonly onPress: () => unknown
  /** Shown but not tappable, such as a topic the Coach cannot answer offline. */
  readonly disabled?: boolean
  /** For a chip that stays chosen, such as a course type: true while it is, and absent for one that only acts. */
  readonly selected?: boolean
  readonly testID?: string
}

/**
 * A short choice that acts at once, such as a topic to ask the Coach about,
 * sitting in a wrapping row with others. Outlined, so a filled button stays
 * the one next step on the screen; a chosen one is tinted, outlined in the
 * accent and bold, so it never rests on colour alone, and grows no wider for
 * a tick at the largest text sizes.
 */
export function Chip({
  label,
  onPress,
  disabled = false,
  selected,
  testID,
}: ChipProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={
        selected === undefined ? { disabled } : { disabled, selected }
      }
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 max-w-full justify-center rounded-full border px-3.5 py-2 active:opacity-70 ${selected === true ? 'border-accent bg-accent-soft' : 'border-border'}`}
    >
      <Text
        className={`text-md ${selected === true ? 'font-semibold' : 'font-medium'} ${disabled ? 'text-muted' : 'text-foreground'}`}
      >
        {label}
      </Text>
    </Pressable>
  )
}
