import { Pressable, useWindowDimensions, View } from 'react-native'

import { stacks } from './layout'
import { Text } from './text'

interface StepperProps {
  readonly label: string
  /** The value in words, such as "6.5 h". */
  readonly value: string
  readonly onDecrease: () => void
  readonly onIncrease: () => void
  readonly canDecrease: boolean
  readonly canIncrease: boolean
  readonly testID?: string
}

// At least 44 points, and growing with the glyph as the text does.
const STEP_BUTTON =
  'aspect-square min-h-11 min-w-11 items-center justify-center rounded-full border border-border p-1 active:opacity-70'

/**
 * A number changed a step at a time. VoiceOver reads it as one adjustable
 * control, swiped up and down, rather than two buttons and a number.
 */
export function Stepper({
  label,
  value,
  onDecrease,
  onIncrease,
  canDecrease,
  canIncrease,
  testID,
}: StepperProps) {
  const { fontScale } = useWindowDimensions()
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'increment' && canIncrease) onIncrease()
        if (nativeEvent.actionName === 'decrement' && canDecrease) onDecrease()
      }}
      className={`gap-3 ${stacks(fontScale) ? '' : 'flex-row items-center'}`}
    >
      <Text className="flex-1 font-medium">{label}</Text>
      <View className="flex-row items-center gap-3">
        <Pressable
          testID={testID === undefined ? undefined : `${testID}-less`}
          onPress={onDecrease}
          disabled={!canDecrease}
          className={`${STEP_BUTTON} ${canDecrease ? '' : 'opacity-40'}`}
        >
          <Text className="font-sans text-xl font-semibold text-foreground">
            −
          </Text>
        </Pressable>
        <Text
          testID={testID === undefined ? undefined : `${testID}-value`}
          className="min-w-16 text-center text-2xl font-semibold"
        >
          {value}
        </Text>
        <Pressable
          testID={testID === undefined ? undefined : `${testID}-more`}
          onPress={onIncrease}
          disabled={!canIncrease}
          className={`${STEP_BUTTON} ${canIncrease ? '' : 'opacity-40'}`}
        >
          <Text className="font-sans text-xl font-semibold text-foreground">
            +
          </Text>
        </Pressable>
      </View>
    </View>
  )
}
