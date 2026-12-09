import { startTransition, useActionState } from 'react'
import { AccessibilityInfo, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { saved } from './haptics'
import { Icon } from './icon'
import { SETTLE_MS, useReduceMotion } from './motion'
import { Text } from './text'

// Long enough to notice in passing, short enough to be gone before the next edit.
const SHOWN_MS = 2500
const SETTLED = (SETTLE_MS / SHOWN_MS) * 100

// Settles in, stays, then fades; under Reduce Motion it appears and goes without moving.
const MOVING = {
  animationName: {
    0: { opacity: 0, transform: [{ scale: 0.8 }] },
    [`${SETTLED}%`]: { opacity: 1, transform: [{ scale: 1 }] },
    '90%': { opacity: 1, transform: [{ scale: 1 }] },
    '100%': { opacity: 0, transform: [{ scale: 1 }] },
  },
  animationDuration: SHOWN_MS,
  animationTimingFunction: 'ease-out',
  animationFillMode: 'forwards',
} as const
const STILL = {
  animationName: {
    0: { opacity: 1 },
    '99.9%': { opacity: 1 },
    '100%': { opacity: 0 },
  },
  animationDuration: SHOWN_MS,
  animationTimingFunction: 'linear',
  animationFillMode: 'forwards',
} as const

/** A brief check and the word Saved, beside what was just saved. */
export function SavedMark() {
  const still = useReduceMotion()
  return (
    <Animated.View testID="saved" style={still ? STILL : MOVING}>
      <View className="min-h-6 flex-row items-center justify-center gap-1.5">
        <Icon
          name="check"
          className="size-5"
          colorClassName="accent-positive"
        />
        <Text className="font-medium">Saved</Text>
      </View>
    </Animated.View>
  )
}

const count = (saves: number) => saves + 1

/**
 * The confirmation a form gives once it saves, with no toast: `confirm` taps
 * a light haptic and tells VoiceOver, and `mark` is the check to show beside
 * the saved value, anew on each save, or null before the first.
 */
export const useSavedConfirmation = () => {
  const [saves, countSave] = useActionState(count, 0)
  const confirm = () => {
    saved()
    AccessibilityInfo.announceForAccessibility('Saved')
    startTransition(countSave)
  }
  return {
    confirm,
    mark: saves === 0 ? null : <SavedMark key={saves} />,
  }
}
