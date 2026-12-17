import { startTransition, useActionState, useRef } from 'react'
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
        <Icon name="check" size={20} colorClassName="accent-positive" />
        <Text className="font-medium">Saved</Text>
      </View>
    </Animated.View>
  )
}

/** A light haptic and "Saved" for VoiceOver, for a form that goes back once it saves, where the new value shows. */
export const confirmSaved = (): void => {
  saved()
  AccessibilityInfo.announceForAccessibility('Saved')
}

interface Shown {
  readonly saves: number
  readonly shown: boolean
}

// Each save shows its own mark; a later save's mark outlives an earlier save's timer.
const showing = (current: Shown, next: Shown): Shown =>
  next.shown || next.saves === current.saves ? next : current

/**
 * The confirmation a form gives once it saves, with no toast: `confirm` taps
 * a light haptic and tells VoiceOver, and `mark` is the check to show beside
 * the saved value, anew on each save, or null before the first and once it
 * has faded, so it holds no space after it goes.
 */
export const useSavedConfirmation = () => {
  const [{ saves, shown }, show] = useActionState(showing, {
    saves: 0,
    shown: false,
  })
  const counted = useRef(0)
  const confirm = () => {
    confirmSaved()
    counted.current += 1
    const save = counted.current
    startTransition(() => show({ saves: save, shown: true }))
    setTimeout(
      () => startTransition(() => show({ saves: save, shown: false })),
      SHOWN_MS
    )
  }
  return {
    confirm,
    mark: shown ? <SavedMark key={saves} /> : null,
  }
}
