import { View } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated'

import { useReduceMotion } from './motion'

// The mark's four bars on its 48-point grid, as packages/brand/src/logo draws them: easy, hard, easy, hard.
const BARS = [
  { x: 6, y: 28, height: 13, easy: true },
  { x: 15.5, y: 9, height: 32, easy: false },
  { x: 25, y: 28, height: 13, easy: true },
  { x: 34.5, y: 9, height: 32, easy: false },
] as const
const GRID = 48
const BAR_WIDTH = 7
const CORNER = 2

/** How far a pull goes before every bar is in, near where iOS starts the update. */
export const PULL_DISTANCE = 80
// The first points of a pull dim the bars, so they light up one by one rather than vanish.
const DIM_DISTANCE = 12
const DIMMED = 0.25
// While it updates the bars swell in turn, left to right, like the intervals of a set.
const PULSE_MS = 1200
const PULSE_STEP_MS = 150
const PULSE_SCALE = 1.18

interface MarkProps {
  /** Its width and height in points. */
  readonly size: number
  /** True while an Update runs, when the bars pulse; still under Reduce Motion. */
  readonly updating?: boolean
  /** How far the screen under it scrolls, negative while pulled down; the bars light up as the pull nears an update. */
  readonly offset?: SharedValue<number>
  readonly testID?: string
}

/**
 * The TrainWise mark, drawn from views so its bars can move. Its order and
 * its two blues stay as the brand book draws them; only their height and
 * light change.
 */
export function Mark({ size, updating = false, offset, testID }: MarkProps) {
  const still = useReduceMotion()
  const unit = size / GRID
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={updating ? 'TrainWise, updating' : 'TrainWise'}
      style={{ width: size, height: size }}
    >
      {BARS.map((bar, index) => (
        <Bar
          key={bar.x}
          index={index}
          easy={bar.easy}
          offset={offset}
          pulsing={updating && !still}
          style={{
            left: bar.x * unit,
            top: bar.y * unit,
            width: BAR_WIDTH * unit,
            height: bar.height * unit,
            borderRadius: CORNER * unit,
          }}
        />
      ))}
    </View>
  )
}

function Bar({
  index,
  easy,
  offset,
  pulsing,
  style,
}: {
  readonly index: number
  readonly easy: boolean
  readonly offset: SharedValue<number> | undefined
  readonly pulsing: boolean
  readonly style: {
    readonly left: number
    readonly top: number
    readonly width: number
    readonly height: number
    readonly borderRadius: number
  }
}) {
  const lit = useAnimatedStyle(() => {
    if (offset === undefined) return { opacity: 1 }
    const pull = -offset.value
    const dim = interpolate(
      pull,
      [0, DIM_DISTANCE],
      [0, 1],
      Extrapolation.CLAMP
    )
    const filled = interpolate(
      pull,
      [(index * PULL_DISTANCE) / 4, ((index + 1) * PULL_DISTANCE) / 4],
      [0, 1],
      Extrapolation.CLAMP
    )
    return { opacity: 1 - dim * (1 - DIMMED) * (1 - filled) }
  })
  return (
    <Animated.View style={[{ position: 'absolute' }, style, lit]}>
      <Animated.View
        className={`flex-1 ${easy ? 'bg-zone-2' : 'bg-accent'}`}
        style={[
          { borderRadius: style.borderRadius, transformOrigin: 'bottom' },
          pulsing
            ? {
                animationName: {
                  '0%': { transform: [{ scaleY: 1 }] },
                  '50%': { transform: [{ scaleY: PULSE_SCALE }] },
                  '100%': { transform: [{ scaleY: 1 }] },
                },
                animationDuration: PULSE_MS,
                animationDelay: index * PULSE_STEP_MS,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
              }
            : {},
        ]}
      />
    </Animated.View>
  )
}
