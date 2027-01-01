import type { ReactNode } from 'react'
import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useReduceMotion } from './motion'

// Slow enough to read as breathing rather than flashing.
const PULSE = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0.5 } },
  animationDuration: 1000,
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
} as const

/**
 * Content on its way, drawn as grey shapes where it will sit, so the screen
 * keeps its layout when it arrives. The shapes pulse gently together, and
 * stand still under Reduce Motion. VoiceOver reads `label` once.
 */
export function Placeholder({
  label,
  children,
}: {
  /** What is on its way, such as "Bringing in your thresholds". */
  readonly label: string
  /** `PlaceholderBlock`s laid out like the content. */
  readonly children: ReactNode
}) {
  const still = useReduceMotion()
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={still ? undefined : PULSE}
    >
      {children}
    </Animated.View>
  )
}

/** One shape inside a `Placeholder`, sized with `className`, such as `h-4 w-32`. */
export function PlaceholderBlock({
  className,
}: {
  readonly className: string
}) {
  return <View className={`rounded-md bg-border ${className}`} />
}

/** A list on its way: `rows` rows of a title over a line of detail. */
export function PlaceholderRows({ rows }: { readonly rows: number }) {
  return (
    <View>
      {Array.from({ length: rows }, (_, at) => (
        <View key={at} className="gap-2 py-3">
          <PlaceholderBlock className="h-4 w-44" />
          <PlaceholderBlock className="h-3 w-60" />
        </View>
      ))}
    </View>
  )
}
