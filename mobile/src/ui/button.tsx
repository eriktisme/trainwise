import { Pressable, Text } from 'react-native'

/*
 * Filled is the one next step on a screen, outline is every other action
 * beside it, and plain is a quiet action in a line of text, such as showing a
 * chart as a table. Destructive is the last step of something that cannot be
 * undone, whose label says what goes. Every button is at least 44 points tall.
 */
const VARIANTS = {
  filled: {
    box: 'min-h-12 rounded-lg bg-accent px-4',
    label: 'text-base font-semibold text-accent-foreground',
  },
  outline: {
    box: 'min-h-11 rounded-lg border border-border px-4',
    label: 'text-md font-medium text-foreground',
  },
  destructive: {
    box: 'min-h-12 rounded-lg bg-caution px-4',
    label: 'text-base font-semibold text-background',
  },
  plain: {
    box: 'min-h-11 self-start',
    label: 'text-md font-medium text-accent',
  },
} as const

interface ButtonProps {
  readonly label: string
  readonly onPress: () => void
  readonly variant?: keyof typeof VARIANTS
  /** Names the button for the Maestro flows, where its words appear elsewhere on the screen too. */
  readonly testID?: string
}

export function Button({
  label,
  onPress,
  variant = 'filled',
  testID,
}: ButtonProps) {
  const style = VARIANTS[variant]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      className={`items-center justify-center py-2 active:opacity-70 ${style.box}`}
    >
      <Text className={`text-center font-sans ${style.label}`}>{label}</Text>
    </Pressable>
  )
}
