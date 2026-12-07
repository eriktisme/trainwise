import { Text, View } from 'react-native'
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg'

import type { Condition } from '@/condition/condition'
import { formatCount, formatMonth } from '@/format/format'

import { useChartColors } from './colors'
import { niceAxis } from './scale'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 150
const LEFT = 24
const RIGHT = 280
const TOP = 10
const BOTTOM = 126

/**
 * Fitness as a solid line and Fatigue as a dashed one, on one axis of
 * Training Load, with today's values called out. VoiceOver reads `label` in
 * place of the lines; the table view has every week's values.
 */
export function TrendChart({
  days,
  label,
}: {
  readonly days: readonly Condition[]
  readonly label: string
}) {
  const colors = useChartColors()
  const today = days.at(-1)
  const first = days[0]
  if (today === undefined || first === undefined) return null
  const values = days.flatMap(({ fitness, fatigue }) => [fitness, fatigue])
  const axis = niceAxis(Math.min(...values), Math.max(...values))
  const x = (index: number) =>
    days.length === 1
      ? RIGHT
      : LEFT + ((RIGHT - LEFT) * index) / (days.length - 1)
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - axis.lo)) / (axis.hi - axis.lo)
  const points = (pick: (day: Condition) => number) =>
    days
      .map((day, index) => `${x(index).toFixed(1)},${y(pick(day)).toFixed(1)}`)
      .join(' ')

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID="trend-chart"
      className="gap-1"
    >
      {/* Above the lines rather than over them, so it never hides today's end of either. */}
      <View className="self-end rounded-md bg-foreground px-2 py-1.5">
        <Text className="font-sans text-xs text-background">
          {`Today: Fitness ${formatCount(today.fitness)} · Fatigue ${formatCount(today.fatigue)}`}
        </Text>
      </View>
      <View className="w-full" style={{ aspectRatio: WIDTH / HEIGHT }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          {axis.ticks.map((tick) => (
            <Line
              key={`grid-${tick}`}
              x1={LEFT}
              x2={RIGHT}
              y1={y(tick)}
              y2={y(tick)}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {axis.ticks.map((tick) => (
            <SvgText
              key={`tick-${tick}`}
              x={0}
              y={y(tick) + 3.5}
              fontSize={10}
              fontFamily="Inter"
              fill={colors.muted}
            >
              {formatCount(tick)}
            </SvgText>
          ))}
          <Polyline
            points={points((day) => day.fatigue)}
            fill="none"
            stroke={colors.fatigue}
            strokeWidth={2}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
          <Polyline
            points={points((day) => day.fitness)}
            fill="none"
            stroke={colors.fitness}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Circle
            cx={x(days.length - 1)}
            cy={y(today.fitness)}
            r={4}
            fill={colors.fitness}
            stroke={colors.background}
            strokeWidth={2}
          />
          <SvgText
            x={LEFT}
            y={HEIGHT - 4}
            fontSize={10}
            fontFamily="Inter"
            fill={colors.muted}
          >
            {formatMonth(first.day)}
          </SvgText>
          <SvgText
            x={RIGHT}
            y={HEIGHT - 4}
            fontSize={10}
            fontFamily="Inter"
            fill={colors.muted}
            textAnchor="end"
          >
            Today
          </SvgText>
        </Svg>
      </View>
    </View>
  )
}
