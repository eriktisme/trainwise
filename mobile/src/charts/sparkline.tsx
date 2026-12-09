import { View } from 'react-native'
import Svg, { Circle, Polyline } from 'react-native-svg'

import { useChartColors } from './colors'

// The drawing's own units; it stretches to the tile's width.
const WIDTH = 120
const HEIGHT = 32
const INSET = 5

/**
 * A measure's shape over a range, with no axis: the line is quiet and the
 * latest week is a dot in its Sport's colour, ringed in the tile's surface. Hidden from VoiceOver, since
 * the tile it sits in says the numbers in words.
 */
export function Sparkline({
  points,
  color,
}: {
  /** Each week's value, `at` from 0, the range's first week, to 1, this one. */
  readonly points: readonly { readonly at: number; readonly value: number }[]
  readonly color: string
}) {
  const colors = useChartColors()
  const last = points[points.length - 1]
  if (last === undefined) return null
  const values = points.map((point) => point.value)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const x = (at: number) => INSET + (WIDTH - 2 * INSET) * at
  // A flat line sits in the middle rather than on the floor.
  const y = (value: number) =>
    hi === lo
      ? HEIGHT / 2
      : HEIGHT - INSET - ((HEIGHT - 2 * INSET) * (value - lo)) / (hi - lo)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="w-full"
      style={{ aspectRatio: WIDTH / HEIGHT }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {points.length > 1 ? (
          <Polyline
            points={points
              .map(
                (point) =>
                  `${x(point.at).toFixed(1)},${y(point.value).toFixed(1)}`
              )
              .join(' ')}
            fill="none"
            stroke={colors.muted}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        <Circle
          cx={x(last.at)}
          cy={y(last.value)}
          r={4}
          fill={color}
          stroke={colors.surface}
          strokeWidth={2}
        />
      </Svg>
    </View>
  )
}
