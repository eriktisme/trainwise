import { startTransition, useActionState, useRef } from 'react'
import type {
  AccessibilityActionEvent,
  GestureResponderEvent,
  LayoutChangeEvent,
} from 'react-native'

// How far a finger moves, in points, before it counts as a drag.
const SLOP = 4

const pick = (_: number | null, next: number | null) => next

const clamp = (index: number, count: number) =>
  Math.min(count - 1, Math.max(0, index))

/**
 * Which day, week or month of a chart is read out: the newest until the
 * person taps the chart or drags sideways across it, or swipes up and down
 * with VoiceOver, which steps `step` at a time. `toIndex` turns a point
 * across the drawing, in its own units up to `width`, into the nearest one.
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
  // Where the finger came down, and whether it has since moved more across than up or down.
  const start = useRef({ x: 0, y: 0 })
  const across = useRef(false)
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
      // A touch only picks once it drags sideways or lifts as a tap, so a scroll that starts on the chart leaves it alone.
      onResponderGrant: (event: GestureResponderEvent) => {
        start.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        }
        across.current = false
      },
      onResponderMove: (event: GestureResponderEvent) => {
        const dx = Math.abs(event.nativeEvent.pageX - start.current.x)
        const dy = Math.abs(event.nativeEvent.pageY - start.current.y)
        if (!across.current && dx > SLOP && dx > dy) across.current = true
        if (across.current) at(event)
      },
      onResponderRelease: at,
      onResponderTerminationRequest: () => !across.current,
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
