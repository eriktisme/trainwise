import { useWindowDimensions, View } from 'react-native'
import Svg, {
  Circle,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from 'react-native-svg'

import { useChartColors } from '@/charts/colors'
import type { Axis } from '@/forecast/describe'
import { rowWidth } from '@/ui/layout'
import { anchorAt, namedTicks, RULER_TEXT } from '@/ui/ruler-labels'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

export interface RangeRow {
  /** What the range is of, such as "Today" or "On the day". */
  readonly label: string
  /** The range in words, such as "1 h 46 to 1 h 58". */
  readonly words: string
  readonly fastestSeconds: number
  readonly likelySeconds: number
  readonly slowestSeconds: number
  /** Drawn in the sport's colour; the others in grey, behind it. */
  readonly strong: boolean
}

export interface RangeMark {
  /** Such as "Target 1 h 55". */
  readonly label: string
  readonly seconds: number
}

// The drawing's units are points, as wide as the ruler is drawn, so its words never shrink below `RULER_TEXT`.
const EDGE = 4
const ROW = 40
const MARK_LINE = 18
const AXIS = 22
const ARROW = 6

/**
 * Forecast ranges on one time axis, faster to the left: a bar from the
 * fastest to the slowest likely result with a dot at the likely middle,
 * one row each, and each Target as a dashed mark across every row, named
 * above it, or as an arrow at the edge when it is off the axis. VoiceOver
 * reads `label`, which says every range and Target in words.
 */
export function ForecastRange(props: ForecastRangeProps) {
  // At the accessibility text sizes the 13-point text cannot grow, so the ranges and Targets follow in words.
  return <Stacking>{(words) => <Ranges {...props} words={words} />}</Stacking>
}

interface ForecastRangeProps {
  readonly rows: readonly RangeRow[]
  readonly marks: readonly RangeMark[]
  readonly axis: Axis
  readonly sport: 'running' | 'cycling'
  readonly label: string
  /** Whether it sits in a Card, whose padding narrows it. */
  readonly inCard?: boolean
  readonly testID?: string
}

function Ranges({
  rows,
  marks,
  axis,
  sport,
  label,
  inCard = false,
  testID,
  words,
}: ForecastRangeProps & { readonly words: boolean }) {
  const colors = useChartColors()
  const WIDTH = rowWidth(useWindowDimensions().width, inCard)
  const { lo, hi, ticks } = axis
  const named = namedTicks(ticks, WIDTH - 2 * EDGE)
  const top = EDGE + MARK_LINE * marks.length
  const height = top + ROW * rows.length + (words ? 4 : AXIS)
  const x = (seconds: number) =>
    EDGE + ((WIDTH - 2 * EDGE) * (seconds - lo)) / (hi - lo)
  const color = sport === 'cycling' ? colors.ride : colors.run
  // The slowest mark is named on the lowest line, nearest the bars; ranked by counting, as Hermes has no toSorted.
  const lineOf = (mark: RangeMark) =>
    marks.length -
    1 -
    marks.filter((other) => other.seconds > mark.seconds).length
  return (
    <View className="gap-1">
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
              y2={top + ROW * rows.length + 2}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {words
            ? null
            : named.map((tick) => (
                <SvgText
                  key={`tick-${tick.seconds}`}
                  x={x(tick.seconds)}
                  y={height - 5}
                  fontSize={RULER_TEXT}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor={anchorAt(x(tick.seconds), tick.label, WIDTH)}
                >
                  {tick.label}
                </SvgText>
              ))}
          {rows.map((row, index) => {
            const y = top + index * ROW
            const fill = row.strong ? color : colors.muted
            return [
              <Rect
                key={`range-${row.label}`}
                x={x(row.fastestSeconds)}
                y={y + 22}
                width={Math.max(
                  x(row.slowestSeconds) - x(row.fastestSeconds),
                  8
                )}
                height={8}
                rx={4}
                fill={fill}
                fillOpacity={0.6}
                stroke={fill}
                strokeWidth={1}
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
            const y = EDGE + MARK_LINE * lineOf(mark) + 13
            const side =
              mark.seconds < lo ? 'faster' : mark.seconds > hi ? 'slower' : 'in'
            if (side !== 'in') {
              // Off the axis, so an arrow at the edge points the way to it.
              const tip = side === 'faster' ? EDGE : WIDTH - EDGE
              const back = side === 'faster' ? tip + ARROW : tip - ARROW
              return [
                <Path
                  key={`mark-${mark.label}`}
                  d={`M${tip} ${y - 4}L${back} ${y - 8}L${back} ${y}Z`}
                  fill={colors.foreground}
                />,
                <SvgText
                  key={`mark-label-${mark.label}`}
                  x={side === 'faster' ? back + 3 : back - 3}
                  y={y}
                  fontSize={RULER_TEXT}
                  fontWeight="600"
                  fontFamily="Inter"
                  fill={colors.foreground}
                  textAnchor={side === 'faster' ? 'start' : 'end'}
                >
                  {mark.label}
                </SvgText>,
              ]
            }
            const at = x(mark.seconds)
            return [
              <Line
                key={`mark-${mark.label}`}
                x1={at}
                x2={at}
                y1={y + 3}
                y2={top + ROW * rows.length + 2}
                stroke={colors.foreground}
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />,
              <SvgText
                key={`mark-label-${mark.label}`}
                x={at}
                y={y}
                fontSize={RULER_TEXT}
                fontWeight="600"
                fontFamily="Inter"
                fill={colors.foreground}
                textAnchor={anchorAt(at, mark.label, WIDTH)}
              >
                {mark.label}
              </SvgText>,
            ]
          })}
          {/* Each row's name last, on a patch of the background about its width, so a Target's dashed line never runs through its letters. */}
          {words
            ? null
            : rows.map((row, index) => [
                <Rect
                  key={`label-back-${row.label}`}
                  x={EDGE - 2}
                  y={top + index * ROW + 1}
                  width={row.label.length * RULER_TEXT * 0.6 + 4}
                  height={RULER_TEXT + 4}
                  fill={colors.background}
                />,
                <SvgText
                  key={`label-${row.label}`}
                  x={EDGE}
                  y={top + index * ROW + 13}
                  fontSize={RULER_TEXT}
                  fontWeight="500"
                  fontFamily="Inter"
                  fill={colors.muted}
                >
                  {row.label}
                </SvgText>,
              ])}
        </Svg>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row flex-wrap justify-between gap-x-3"
      >
        <Text variant="caption">← Faster</Text>
        {words ? null : <Text variant="caption">{axis.unit}</Text>}
      </View>
      {words ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="gap-0.5"
        >
          {rows.map((row) => (
            <Text key={row.label} variant="caption">
              {`${row.label}: ${row.words}`}
            </Text>
          ))}
          {marks.map((mark) => (
            <Text key={mark.label} variant="caption">
              {mark.label}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}
