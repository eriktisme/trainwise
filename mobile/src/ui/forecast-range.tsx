import { View } from 'react-native'
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg'

import { useChartColors } from '@/charts/colors'

export interface RangeRow {
  /** What the range is of, such as "Today" or "On the day". */
  readonly label: string
  readonly fastestSeconds: number
  readonly likelySeconds: number
  readonly slowestSeconds: number
  /** Drawn in the sport's colour; the others in grey, behind it. */
  readonly strong: boolean
}

export interface RangeMark {
  /** Such as "Target 1:55". */
  readonly label: string
  readonly seconds: number
}

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const EDGE = 4
const ROW = 38
const MARK_LINE = 16
const AXIS = 20

/**
 * Forecast ranges on one time axis, faster to the left: a bar from the
 * fastest to the slowest likely result with a dot at the likely middle,
 * one row each, and each Target as a dashed mark across every row, named
 * above it. The ranges are never one number, and VoiceOver reads `label`,
 * which says every range and Target in words, so nothing rests on the drawing.
 */
export function ForecastRange({
  rows,
  marks,
  ticks,
  lo,
  hi,
  sport,
  label,
  testID,
}: {
  readonly rows: readonly RangeRow[]
  readonly marks: readonly RangeMark[]
  /** The axis's round times and their words, from `lo` to `hi`. */
  readonly ticks: readonly {
    readonly seconds: number
    readonly label: string
  }[]
  readonly lo: number
  readonly hi: number
  readonly sport: 'running' | 'cycling'
  readonly label: string
  readonly testID?: string
}) {
  const colors = useChartColors()
  const top = EDGE + MARK_LINE * marks.length
  const height = top + ROW * rows.length + AXIS
  const x = (seconds: number) =>
    EDGE + ((WIDTH - 2 * EDGE) * (seconds - lo)) / (hi - lo)
  const color = sport === 'cycling' ? colors.ride : colors.run
  // The slowest mark is named on the lowest line, nearest the bars; ranked by counting, as Hermes has no toSorted.
  const lineOf = (mark: RangeMark) =>
    marks.length -
    1 -
    marks.filter((other) => other.seconds > mark.seconds).length
  const anchorAt = (at: number) =>
    at < 40 ? 'start' : at > WIDTH - 40 ? 'end' : 'middle'

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="w-full"
      style={{ aspectRatio: WIDTH / height }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${height}`}>
        {ticks.map((tick) => (
          <Line
            key={`grid-${tick.seconds}`}
            x1={x(tick.seconds)}
            x2={x(tick.seconds)}
            y1={top}
            y2={height - AXIS + 2}
            stroke={colors.border}
            strokeWidth={1}
          />
        ))}
        {ticks.map((tick, index) => (
          <SvgText
            key={`tick-${tick.seconds}`}
            x={x(tick.seconds)}
            y={height - 4}
            fontSize={10}
            fontFamily="Inter"
            fill={colors.muted}
            textAnchor={
              index === 0
                ? 'start'
                : index === ticks.length - 1
                  ? 'end'
                  : 'middle'
            }
          >
            {tick.label}
          </SvgText>
        ))}
        {rows.map((row, index) => {
          const y = top + index * ROW
          const fill = row.strong ? color : colors.muted
          return [
            <SvgText
              key={`label-${row.label}`}
              x={EDGE}
              y={y + 12}
              fontSize={10}
              fontWeight="500"
              fontFamily="Inter"
              fill={colors.muted}
            >
              {row.label}
            </SvgText>,
            <Rect
              key={`range-${row.label}`}
              x={x(row.fastestSeconds)}
              y={y + 22}
              width={Math.max(x(row.slowestSeconds) - x(row.fastestSeconds), 8)}
              height={8}
              rx={4}
              fill={fill}
              opacity={0.35}
            />,
            <Circle
              key={`likely-${row.label}`}
              cx={x(row.likelySeconds)}
              cy={y + 26}
              r={5.5}
              fill={fill}
              stroke={colors.background}
              strokeWidth={2}
            />,
          ]
        })}
        {marks.map((mark) => {
          const at = x(mark.seconds)
          const y = EDGE + MARK_LINE * lineOf(mark) + 10
          return [
            <Line
              key={`mark-${mark.label}`}
              x1={at}
              x2={at}
              y1={y + 3}
              y2={height - AXIS + 2}
              stroke={colors.foreground}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />,
            <SvgText
              key={`mark-label-${mark.label}`}
              x={at}
              y={y}
              fontSize={10}
              fontWeight="600"
              fontFamily="Inter"
              fill={colors.foreground}
              textAnchor={anchorAt(at)}
            >
              {mark.label}
            </SvgText>,
          ]
        })}
      </Svg>
    </View>
  )
}
