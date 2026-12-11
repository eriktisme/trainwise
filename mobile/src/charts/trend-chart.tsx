import { Text, View } from 'react-native'
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg'

import type { Condition } from '@/condition/condition'
import { dayReadout } from '@/condition/describe'
import { formatCount, formatMonth } from '@/format/format'
import { Stacking } from '@/ui/stacking'

import { useChartColors } from './colors'
import { niceAxis } from './scale'
import { useScrub } from './scrub'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 150
const LEFT = 24
const RIGHT = 280
const TOP = 10
const BOTTOM = 126

/**
 * Fitness as a solid line and Fatigue as a dashed one, on one axis of
 * Training Load. Above it, the values of today, or of the day the person
 * presses and drags to; VoiceOver reads `label`, then that day, and swipes
 * up and down a week at a time. The table view has every week's values.
 */
export function TrendChart(props: TrendChartProps) {
  return (
    <Stacking>
      {(stacked) => <TrendChartContent {...props} stacked={stacked} />}
    </Stacking>
  )
}

interface TrendChartProps {
  readonly days: readonly Condition[]
  readonly label: string
  readonly today: Date
}

function TrendChartContent({
  days,
  label,
  today,
  stacked,
}: TrendChartProps & { readonly stacked: boolean }) {
  const colors = useChartColors()
  const x = (index: number) =>
    days.length === 1
      ? RIGHT
      : LEFT + ((RIGHT - LEFT) * index) / (days.length - 1)
  const { index, touch, adjustable } = useScrub({
    count: days.length,
    width: WIDTH,
    step: 7,
    toIndex: (unit) =>
      Math.round(((unit - LEFT) / (RIGHT - LEFT)) * (days.length - 1)),
  })
  const chosen = days[index]
  const first = days[0]
  if (chosen === undefined || first === undefined) return null
  const values = days.flatMap(({ fitness, fatigue }) => [fitness, fatigue])
  const axis = niceAxis(Math.min(...values), Math.max(...values))
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - axis.lo)) / (axis.hi - axis.lo)
  const points = (pick: (day: Condition) => number) =>
    days
      .map((day, at) => `${x(at).toFixed(1)},${y(pick(day)).toFixed(1)}`)
      .join(' ')
  const readout = dayReadout(chosen, today)
  // At the accessibility text sizes the 10-point ticks cannot grow, so the table carries the values instead.
  const ticks = !stacked

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityValue={{ text: readout }}
      {...adjustable}
      testID="trend-chart"
      className="gap-1"
    >
      {/* Above the lines rather than over them, so it never hides either. */}
      <View
        testID="trend-readout"
        className="self-end rounded-md bg-foreground px-2 py-1.5"
      >
        <Text className="font-sans text-xs text-background">{readout}</Text>
      </View>
      <View
        {...touch}
        className="w-full"
        style={{ aspectRatio: WIDTH / HEIGHT }}
      >
        <View pointerEvents="none" className="size-full">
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
            {ticks
              ? axis.ticks.map((tick) => (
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
                ))
              : null}
            <Line
              x1={x(index)}
              x2={x(index)}
              y1={TOP}
              y2={BOTTOM}
              stroke={colors.muted}
              strokeWidth={1}
            />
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
              cx={x(index)}
              cy={y(chosen.fatigue)}
              r={4}
              fill={colors.fatigue}
              stroke={colors.background}
              strokeWidth={2}
            />
            <Circle
              cx={x(index)}
              cy={y(chosen.fitness)}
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
      {ticks ? null : (
        <Text className="font-sans text-xs text-muted">
          Every value is in the table.
        </Text>
      )}
    </View>
  )
}
