import { startTransition, useActionState, useRef } from 'react'
import type {
  AccessibilityActionEvent,
  GestureResponderEvent,
  LayoutChangeEvent,
} from 'react-native'

const pick = (_: number | null, next: number | null) => next

const clamp = (index: number, count: number) =>
  Math.min(count - 1, Math.max(0, index))

/**
 * Which day or week of a chart is read out: the newest until the person
 * presses and drags across the chart, or swipes up and down with VoiceOver,
 * which steps `step` at a time. `toIndex` turns a point across the drawing,
 * in its own units up to `width`, into the nearest day or week.
 */
export function useScrub({
  count,
  width,
  step,
  toIndex,
}: {
  readonly count: number
  readonly width: number
  readonly step: number
  readonly toIndex: (unit: number) => number
}) {
  const [chosen, choose] = useActionState(pick, null)
  const shown = useRef(0)
  const index = chosen === null ? count - 1 : clamp(chosen, count)
  const at = (event: GestureResponderEvent) => {
    if (shown.current <= 0) return
    const next = clamp(
      toIndex((event.nativeEvent.locationX * width) / shown.current),
      count
    )
    if (next !== index) startTransition(() => choose(next))
  }
  return {
    index,
    touch: {
      onLayout: (event: LayoutChangeEvent) => {
        shown.current = event.nativeEvent.layout.width
      },
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderGrant: at,
      onResponderMove: at,
    },
    adjustable: {
      accessibilityRole: 'adjustable' as const,
      accessibilityActions: [
        { name: 'increment' as const },
        { name: 'decrement' as const },
      ],
      onAccessibilityAction: (event: AccessibilityActionEvent) => {
        const by = event.nativeEvent.actionName === 'increment' ? step : -step
        startTransition(() => choose(clamp(index + by, count)))
      },
    },
  }
}
