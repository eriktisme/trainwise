import { View } from 'react-native'
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg'

import { useChartColors } from '@/charts/colors'

import type { WeekDay } from './week'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 112
const SIDE = 16
const TOP = 10
const BOTTOM = 88

/**
 * A part's week as a dot a day over its Usual Range's band, with a gap for a
 * day with no value. Hidden from VoiceOver, since the table beside it reads
 * every value.
 */
export function WeekChart({
  days,
  low,
  high,
}: {
  readonly days: readonly WeekDay[]
  readonly low?: number
  readonly high?: number
}) {
  const colors = useChartColors()
  const values = days.flatMap(({ value }) =>
    value === undefined ? [] : [value]
  )
  const all = [
    ...values,
    ...(low === undefined || high === undefined ? [] : [low, high]),
  ]
  if (all.length === 0) return null
  const spread = Math.max(Math.max(...all) - Math.min(...all), 1)
  const lo = Math.min(...all) - spread * 0.15
  const hi = Math.max(...all) + spread * 0.15
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - lo)) / (hi - lo)
  const x = (index: number) =>
    SIDE + ((WIDTH - 2 * SIDE) * index) / Math.max(days.length - 1, 1)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="w-full"
      style={{ aspectRatio: WIDTH / HEIGHT }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {low === undefined || high === undefined ? null : (
          <>
            <Rect
              x={0}
              y={y(high)}
              width={WIDTH}
              height={y(low) - y(high)}
              rx={4}
              fill={colors.band}
            />
            {[low, high].map((edge) => (
              <Line
                key={edge}
                x1={0}
                x2={WIDTH}
                y1={y(edge)}
                y2={y(edge)}
                stroke={colors.muted}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))}
          </>
        )}
        {days.map((day, index) => (
          <SvgText
            key={day.day}
            x={x(index)}
            y={HEIGHT - 6}
            fontSize={10}
            fontFamily="Inter"
            fill={colors.muted}
            textAnchor="middle"
          >
            {day.label.slice(0, 3)}
          </SvgText>
        ))}
        {days.map((day, index) =>
          day.value === undefined ? null : (
            <Circle
              key={day.day}
              cx={x(index)}
              cy={y(day.value)}
              r={4.5}
              fill={colors.foreground}
              stroke={colors.background}
              strokeWidth={2}
            />
          )
        )}
      </Svg>
    </View>
  )
}
