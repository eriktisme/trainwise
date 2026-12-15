import { Pressable, View } from 'react-native'

import { Icon } from './icon'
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
 * the one next step on the screen; a chosen one is tinted, bold and ticked,
 * so it never rests on colour alone.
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
      className={`min-h-11 justify-center rounded-full border px-3.5 py-2 active:opacity-70 ${selected === true ? 'border-accent bg-accent-soft' : 'border-border'}`}
    >
      <View className="flex-row items-center gap-1.5">
        {selected === true ? (
          <Icon name="check" size={16} colorClassName="accent-accent" />
        ) : null}
        <Text
          className={`text-md ${selected === true ? 'font-semibold' : 'font-medium'} ${disabled ? 'text-muted' : 'text-foreground'}`}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  )
}
