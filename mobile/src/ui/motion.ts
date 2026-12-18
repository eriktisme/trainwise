import { useSyncExternalStore } from 'react'
import { AccessibilityInfo } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'

/*
 * The only motion in the app, short and quiet: a button presses in, a new
 * row or card fades into place, a passing note fades in and out, a done mark
 * settles in. Each is drawn as a Reanimated CSS animation or transition, so
 * it needs no effect, and each stops when Reduce Motion is on.
 */
export const PRESS_MS = 150
export const FADE_MS = 200
export const SETTLE_MS = 250
/** How far a button presses in. */
export const PRESSED_SCALE = 0.97

/*
 * Whether Reduce Motion is on, read as a subscription to the system setting,
 * since Reanimated only reads it once, when the app starts. iOS answers
 * asynchronously, so until it does, that first reading stands.
 */
let reduceMotion: boolean | undefined

const subscribeToReduceMotion = (onChange: () => void): (() => void) => {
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

/** True while Reduce Motion is on, following the setting as it changes. */
export const useReduceMotion = (): boolean => {
  const atLaunch = useReducedMotion()
  return useSyncExternalStore(
    subscribeToReduceMotion,
    () => reduceMotion ?? atLaunch
  )
}

const EASE_OUT = 'ease-out'

/** The style that fades something new into place, or nothing under Reduce Motion. */
export const fadeIn = (still: boolean) =>
  still
    ? {}
    : {
        animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
        animationDuration: FADE_MS,
        animationTimingFunction: EASE_OUT,
      }

/** The style that fades something in or out as `shown` changes, or switches it at once under Reduce Motion. */
export const fadeTo = (shown: boolean, still: boolean) => ({
  opacity: shown ? 1 : 0,
  ...(still
    ? {}
    : {
        transitionProperty: 'opacity',
        transitionDuration: FADE_MS,
        transitionTimingFunction: EASE_OUT,
      }),
})

/** The style that settles a done mark in, growing slightly as it appears. */
export const settleIn = (still: boolean) =>
  still
    ? {}
    : {
        animationName: {
          from: { opacity: 0, transform: [{ scale: 0.8 }] },
          to: { opacity: 1, transform: [{ scale: 1 }] },
        },
        animationDuration: SETTLE_MS,
        animationTimingFunction: EASE_OUT,
      }

/** The style a pressable takes while pressed: in slightly, or as it is under Reduce Motion. */
export const pressIn = (pressed: boolean, still: boolean) =>
  still
    ? {}
    : {
        transform: [{ scale: pressed ? PRESSED_SCALE : 1 }],
        transitionProperty: 'transform',
        transitionDuration: PRESS_MS,
        transitionTimingFunction: EASE_OUT,
      }
