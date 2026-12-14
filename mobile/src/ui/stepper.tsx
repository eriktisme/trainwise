import { Pressable, View } from 'react-native'

import { Stacking } from './stacking'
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
  'min-h-11 min-w-11 items-center justify-center rounded-full border border-border p-1 active:opacity-70'

// Square from its own height, since the glyph is far narrower than its line and a circle sized by width cut it off at the largest text sizes.
const VALUE = 'text-2xl font-semibold'

const STEP_GLYPH =
  'aspect-square text-center font-sans text-xl leading-none font-semibold text-foreground'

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
  return (
    <Stacking>
      {(stacked) => (
        <View
          testID={testID}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: value }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'increment' && canIncrease)
              onIncrease()
            if (nativeEvent.actionName === 'decrement' && canDecrease)
              onDecrease()
          }}
          className={`gap-3 ${stacked ? '' : 'flex-row items-center'}`}
        >
          {/* flex-1 only in a row: in a column it collapses the label to no height. */}
          <Text className={`font-medium ${stacked ? '' : 'flex-1'}`}>
            {label}
          </Text>
          {/* Stacked, the value gets a line of its own, so a long one such as a date never breaks mid-word between the buttons. */}
          {stacked ? (
            <Text
              testID={testID === undefined ? undefined : `${testID}-value`}
              className={VALUE}
            >
              {value}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-3">
            <Pressable
              testID={testID === undefined ? undefined : `${testID}-less`}
              onPress={onDecrease}
              disabled={!canDecrease}
              className={`${STEP_BUTTON} ${canDecrease ? '' : 'opacity-40'}`}
            >
              <Text className={STEP_GLYPH}>−</Text>
            </Pressable>
            {stacked ? null : (
              <Text
                testID={testID === undefined ? undefined : `${testID}-value`}
                className={`min-w-16 text-center ${VALUE}`}
              >
                {value}
              </Text>
            )}
            <Pressable
              testID={testID === undefined ? undefined : `${testID}-more`}
              onPress={onIncrease}
              disabled={!canIncrease}
              className={`${STEP_BUTTON} ${canIncrease ? '' : 'opacity-40'}`}
            >
              <Text className={STEP_GLYPH}>+</Text>
            </Pressable>
          </View>
        </View>
      )}
    </Stacking>
  )
}
