import { View } from 'react-native'
import Svg, {
  Circle,
  Line,
  Polygon,
  Polyline,
  Text as SvgText,
} from 'react-native-svg'

import type { historyChart } from '@/forecast/describe'
import type { RangeMark } from '@/ui/forecast-range'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { useChartColors } from './colors'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 150
const LEFT = 34
const RIGHT = 282
const TOP = 8
const BOTTOM = 128

type Drawing = NonNullable<ReturnType<typeof historyChart>>

/**
 * The range on the day, week by week: a band from the fastest to the
 * slowest likely result and a line through the likely middle, faster at the
 * top, each week placed by its date so a missing week leaves a gap, and each
 * Target as a dashed line named at its start. VoiceOver reads `label`; the
 * table view has every week's range.
 */
export function ForecastHistoryChart(props: ForecastHistoryChartProps) {
  return (
    <Stacking>
      {(stacked) => (
        <ForecastHistoryChartContent {...props} stacked={stacked} />
      )}
    </Stacking>
  )
}

interface ForecastHistoryChartProps {
  readonly drawing: Drawing
  readonly marks: readonly RangeMark[]
  readonly sport: 'running' | 'cycling'
  readonly label: string
}

function ForecastHistoryChartContent({
  drawing,
  marks,
  sport,
  label,
  stacked,
}: ForecastHistoryChartProps & { readonly stacked: boolean }) {
  const colors = useChartColors()
  const { points, axis } = drawing
  const last = points.at(-1)
  if (last === undefined) return null
  const x = (at: number) =>
    points.length === 1 ? RIGHT : LEFT + (RIGHT - LEFT) * at
  const y = (seconds: number) =>
    TOP + ((BOTTOM - TOP) * (seconds - axis.lo)) / (axis.hi - axis.lo)
  const along = (pick: (point: Drawing['points'][number]) => number) =>
    points.map(
      (point) => `${x(point.at).toFixed(1)},${y(pick(point)).toFixed(1)}`
    )
  const slowest = along((point) => point.slowestSeconds)
  // Back along the slow edge, read from the end, as Hermes has no toReversed.
  const band = [
    ...along((point) => point.fastestSeconds),
    ...slowest.map((_, index) => slowest[slowest.length - 1 - index]),
  ].join(' ')
  const color = sport === 'cycling' ? colors.ride : colors.run
  // At the accessibility text sizes the 10-point ticks cannot grow, so the table carries the values instead.
  const ticks = !stacked
  const shown = marks.filter(
    (mark) => mark.seconds >= axis.lo && mark.seconds <= axis.hi
  )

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
              key={`grid-${tick.seconds}`}
              x1={LEFT}
              x2={RIGHT}
              y1={y(tick.seconds)}
              y2={y(tick.seconds)}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {ticks
            ? axis.ticks.map((tick) => (
                <SvgText
                  key={`tick-${tick.seconds}`}
                  x={LEFT - 5}
                  y={y(tick.seconds) + 3.5}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor="end"
                >
                  {tick.label}
                </SvgText>
              ))
            : null}
          <Polygon points={band} fill={color} opacity={0.3} />
          {shown.map((mark) => [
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
            points={along((point) => point.likelySeconds).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Circle
            cx={x(last.at)}
            cy={y(last.likelySeconds)}
            r={4}
            fill={color}
            stroke={colors.background}
            strokeWidth={2}
          />
          {ticks && points.length > 1 ? (
            <SvgText
              x={LEFT}
              y={HEIGHT - 4}
              fontSize={10}
              fontFamily="Inter"
              fill={colors.muted}
            >
              {drawing.from}
            </SvgText>
          ) : null}
          {ticks ? (
            <SvgText
              x={RIGHT}
              y={HEIGHT - 4}
              fontSize={10}
              fontFamily="Inter"
              fill={colors.muted}
              textAnchor="end"
            >
              {drawing.to}
            </SvgText>
          ) : null}
        </Svg>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row flex-wrap justify-between gap-x-3"
      >
        <Text variant="caption">↑ Faster</Text>
        <Text variant="caption">
          {ticks
            ? axis.unit
            : `${drawing.from} to ${drawing.to}. Every value is in the table.`}
        </Text>
      </View>
    </View>
  )
}
