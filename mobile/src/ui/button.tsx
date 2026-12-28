import { startTransition, useActionState, useRef } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { createGuard } from './guard'
import { pressIn, useReduceMotion } from './motion'
import { holdNames } from './names'
import { useWaitStage } from './use-wait-stage'

/*
 * Filled is the one next step on a screen, outline is every other action
 * beside it, and plain is a quiet action in a line of text, such as showing a
 * chart as a table. On a caution note, onCaution takes outline's place.
 * Destructive is the last step of something that cannot be
 * undone, whose label says what goes. Every button is at least 44 points tall.
 */
const VARIANTS = {
  filled: {
    box: 'items-center min-h-12 rounded-lg bg-accent px-4',
    label: 'text-center text-base font-semibold text-accent-foreground',
    spinner: 'accent-accent-foreground',
  },
  outline: {
    box: 'items-center min-h-11 rounded-lg border border-border px-4',
    label: 'text-center text-md font-medium text-foreground',
    spinner: 'accent-muted',
  },
  onCaution: {
    // The hairline of outline disappears on a caution note's fill.
    box: 'items-center min-h-11 rounded-lg border border-caution px-4',
    label: 'text-center text-md font-medium text-foreground',
    spinner: 'accent-caution',
  },
  destructive: {
    box: 'items-center min-h-12 rounded-lg bg-danger px-4',
    label: 'text-center text-base font-semibold text-background',
    spinner: 'accent-background',
  },
  plain: {
    // Left-aligned like the text it sits in, also when a large text size wraps it.
    box: 'min-h-11 items-start self-start',
    label: 'text-md font-medium text-accent',
    spinner: 'accent-accent',
  },
} as const

interface ButtonProps {
  readonly label: string
  /**
   * What the button does. When it returns a promise, such as sending
   * something, the button shows it is working and ignores every tap until
   * the promise settles, so nothing is sent twice.
   */
  readonly onPress: () => unknown
  readonly variant?: keyof typeof VARIANTS
  /** Names the button for the Maestro flows, where its words appear elsewhere on the screen too. */
  readonly testID?: string
  /** What happens on a tap, for VoiceOver, when the label alone does not say. */
  readonly hint?: string
}

export function Button({
  label,
  onPress,
  variant = 'filled',
  testID,
  hint,
}: ButtonProps) {
  const style = VARIANTS[variant]
  const still = useReduceMotion()
  // Kept outside render state, so a second tap before the next render is ignored too.
  const guard = useRef(createGuard())
  const [, run, pending] = useActionState(
    async (_: undefined, work: Promise<void>) => {
      await work
      return undefined
    },
    undefined
  )
  // The spinner waits a moment, so a quick answer never flashes it.
  const working = useWaitStage(pending) !== 'hidden'

  const press = () => {
    const work = guard.current(onPress)
    if (work !== undefined) startTransition(() => run(work))
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ busy: pending, disabled: pending }}
      testID={testID}
      onPress={press}
      className={variant === 'plain' ? 'self-start' : undefined}
    >
      {({ pressed }) => (
        <Animated.View style={pressIn(pressed && !pending, still)}>
          <View
            className={`justify-center py-2 ${style.box} ${pressed || pending ? 'opacity-70' : ''}`}
          >
            {/* The label keeps its place while the spinner covers it, so the button neither moves nor resizes. */}
            <Text
              className={`font-sans ${style.label} ${working ? 'opacity-0' : ''}`}
            >
              {holdNames(label)}
            </Text>
            {working ? (
              <View className="absolute inset-0 items-center justify-center">
                <ActivityIndicator
                  animating={!still}
                  hidesWhenStopped={false}
                  colorClassName={style.spinner}
                />
              </View>
            ) : null}
          </View>
        </Animated.View>
      )}
    </Pressable>
  )
}
