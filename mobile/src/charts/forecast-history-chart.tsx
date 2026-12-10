import type { ResultRange } from '@repo/contracts'
import { Text, useWindowDimensions, View } from 'react-native'
import Svg, {
  Circle,
  Line,
  Polygon,
  Polyline,
  Text as SvgText,
} from 'react-native-svg'

import { tickLabel, timeAxis } from '@/forecast/describe'
import type { RangeMark } from '@/ui/forecast-range'
import { stacks } from '@/ui/layout'

import { useChartColors } from './colors'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 150
const LEFT = 30
const RIGHT = 282
const TOP = 8
const BOTTOM = 128

/**
 * The range on the day, week by week: a light band from the fastest to the
 * slowest likely result and a line through the likely middle, faster at the
 * top, with each Target as a dashed line named at its start. VoiceOver reads
 * `label`; the table view has every week's range.
 */
export function ForecastHistoryChart({
  weeks,
  marks,
  sport,
  label,
}: {
  /** Oldest first. */
  readonly weeks: readonly ResultRange[]
  readonly marks: readonly RangeMark[]
  readonly sport: 'running' | 'cycling'
  readonly label: string
}) {
  const colors = useChartColors()
  const { fontScale } = useWindowDimensions()
  const last = weeks.at(-1)
  if (last === undefined) return null
  const axis = timeAxis([
    ...weeks.flatMap((week) => [week.fastestSeconds, week.slowestSeconds]),
    ...marks.map((mark) => mark.seconds),
  ])
  const x = (index: number) =>
    weeks.length === 1
      ? RIGHT
      : LEFT + ((RIGHT - LEFT) * index) / (weeks.length - 1)
  const y = (seconds: number) =>
    TOP + ((BOTTOM - TOP) * (seconds - axis.lo)) / (axis.hi - axis.lo)
  const along = (pick: (week: ResultRange) => number) =>
    weeks.map(
      (week, index) => `${x(index).toFixed(1)},${y(pick(week)).toFixed(1)}`
    )
  const slowest = along((week) => week.slowestSeconds)
  // Back along the slow edge, read from the end, as Hermes has no toReversed.
  const band = [
    ...along((week) => week.fastestSeconds),
    ...slowest.map((_, index) => slowest[slowest.length - 1 - index]),
  ].join(' ')
  const color = sport === 'cycling' ? colors.ride : colors.run
  // At the accessibility text sizes the 10-point ticks cannot grow, so the table carries the values instead.
  const ticks = !stacks(fontScale)

  return (
    <View
      testID="forecast-history-chart"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="gap-1"
    >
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
          {ticks
            ? axis.ticks.map((tick) => (
                <SvgText
                  key={`tick-${tick}`}
                  x={LEFT - 5}
                  y={y(tick) + 3.5}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor="end"
                >
                  {tickLabel(tick, axis.hi)}
                </SvgText>
              ))
            : null}
          <Polygon points={band} fill={color} opacity={0.16} />
          {marks.map((mark) => [
            <Line
              key={`mark-${mark.label}`}
              x1={LEFT}
              x2={RIGHT}
              y1={y(mark.seconds)}
              y2={y(mark.seconds)}
              stroke={colors.foreground}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />,
            <SvgText
              key={`mark-label-${mark.label}`}
              x={LEFT + 4}
              y={y(mark.seconds) - 4}
              fontSize={10}
              fontWeight="600"
              fontFamily="Inter"
              fill={colors.foreground}
            >
              {mark.label}
            </SvgText>,
          ])}
          <Polyline
            points={along((week) => week.likelySeconds).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Circle
            cx={x(weeks.length - 1)}
            cy={y(last.likelySeconds)}
            r={4}
            fill={color}
            stroke={colors.background}
            strokeWidth={2}
          />
          {weeks.length > 1 ? (
            <SvgText
              x={LEFT}
              y={HEIGHT - 4}
              fontSize={10}
              fontFamily="Inter"
              fill={colors.muted}
            >
              {weeks.length === 2
                ? '1 week ago'
                : `${weeks.length - 1} weeks ago`}
            </SvgText>
          ) : null}
          <SvgText
            x={RIGHT}
            y={HEIGHT - 4}
            fontSize={10}
            fontFamily="Inter"
            fill={colors.muted}
            textAnchor="end"
          >
            This week
          </SvgText>
        </Svg>
      </View>
      {ticks ? null : (
        <Text className="font-sans text-xs text-muted">
          Every value is in the table.
        </Text>
      )}
    </View>
  )
}
