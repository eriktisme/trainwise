import { View } from 'react-native'
import Svg, {
  Circle,
  Line,
  Polyline,
  Rect,
  Text as SvgText,
} from 'react-native-svg'

import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { useChartColors } from './colors'
import { ChartReadout } from './readout'
import { useScrub } from './scrub'

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 112
const LEFT = 8
const RIGHT = 280
const TOP = 10
const BOTTOM = 92

export interface SignChartProps {
  /** Each month's value, oldest first, `at` from 0, the first month, to 1, the last, and what the chart reads out when it is chosen. */
  readonly points: readonly {
    readonly at: number
    readonly value: number
    readonly readout: string
  }[]
  /** Which way is better, drawn at the top. */
  readonly better: 'lower' | 'higher'
  /** An aim as a green band from its edge to its best end, or the chart's top with none. */
  readonly aim?: { readonly best: number | undefined; readonly edge: number }
  readonly color: string
  readonly from: string
  readonly to: string
  /** Every month's value in words, for VoiceOver. */
  readonly label: string
  readonly testID?: string
}

/**
 * A sign's month by month line, better at the top, with no value axis: the
 * header above says where it went from and to, and the table has every
 * month. An aim shows as a soft green band, named once. Above it, the
 * newest month, or the one the person presses or drags to; VoiceOver reads
 * `label`, then that month, and swipes up and down a month at a time.
 */
export function SignChart(props: SignChartProps) {
  return (
    <Stacking>
      {(stacked) => <SignChartContent {...props} stacked={stacked} />}
    </Stacking>
  )
}

function SignChartContent({
  points,
  better,
  aim,
  color,
  from,
  to,
  label,
  testID,
  stacked,
}: SignChartProps & { readonly stacked: boolean }) {
  const colors = useChartColors()
  const x = (at: number) => LEFT + (RIGHT - LEFT) * at
  const { index, touch, adjustable } = useScrub({
    count: points.length,
    width: WIDTH,
    step: 1,
    // Months can be missing, so the nearest point rather than an even slot.
    toIndex: (unit) =>
      points.reduce(
        (near, point, at) =>
          Math.abs(x(point.at) - unit) <
          Math.abs(x(points[near]?.at ?? 0) - unit)
            ? at
            : near,
        0
      ),
  })
  const chosen = points[index]
  if (chosen === undefined) return null
  const values = points.map(({ value }) => value)
  // The aim's edge joins the scale, so the band shows however far off the line is.
  const lo = Math.min(...values, ...(aim === undefined ? [] : [aim.edge]))
  const hi = Math.max(...values, ...(aim === undefined ? [] : [aim.edge]))
  // At least 8% of the values' size from bottom to top, so a few seconds of noise never fills the chart as if it were a big move; a flat line sits in the middle.
  const least = ((hi + lo) / 2) * 0.08
  const pad = Math.max((least - (hi - lo)) / 2, 0) + (hi - lo) * 0.15
  const top = better === 'lower' ? lo - pad : hi + pad
  const bottom = better === 'lower' ? hi + pad : lo - pad
  const y = (value: number) =>
    Math.min(
      BOTTOM,
      Math.max(TOP, TOP + ((BOTTOM - TOP) * (value - top)) / (bottom - top))
    )
  const band =
    aim === undefined
      ? undefined
      : {
          from: aim.best === undefined ? TOP : y(aim.best),
          to: y(aim.edge),
        }
  // At the accessibility text sizes the 10-point labels cannot grow, so the words below carry them.
  const words = !stacked

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityValue={{ text: chosen.readout }}
      {...adjustable}
      testID={testID}
      className="gap-1"
    >
      <ChartReadout
        text={chosen.readout}
        all={points.map(({ readout }) => readout)}
        testID="sign-readout"
      />
      <View
        {...touch}
        className="w-full"
        style={{ aspectRatio: WIDTH / HEIGHT }}
      >
        <View pointerEvents="none" className="size-full">
          <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            {band === undefined ? null : (
              <>
                <Rect
                  x={LEFT}
                  y={band.from}
                  width={RIGHT - LEFT}
                  height={Math.max(band.to - band.from, 2)}
                  fill={colors.positiveSoft}
                />
                <Line
                  x1={LEFT}
                  x2={RIGHT}
                  y1={band.to}
                  y2={band.to}
                  stroke={colors.positive}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {words ? (
                  <SvgText
                    x={RIGHT - 2}
                    y={band.to - 4}
                    fontSize={10}
                    fontWeight="600"
                    fontFamily="Inter"
                    fill={colors.positive}
                    textAnchor="end"
                  >
                    Your aim
                  </SvgText>
                ) : null}
              </>
            )}
            <Line
              x1={LEFT}
              x2={RIGHT}
              y1={BOTTOM + 4}
              y2={BOTTOM + 4}
              stroke={colors.border}
              strokeWidth={1}
            />
            <Line
              x1={x(chosen.at)}
              x2={x(chosen.at)}
              y1={TOP}
              y2={BOTTOM + 4}
              stroke={colors.border}
              strokeWidth={1}
            />
            <Polyline
              points={points
                .map(
                  (point) =>
                    `${x(point.at).toFixed(1)},${y(point.value).toFixed(1)}`
                )
                .join(' ')}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {points.map((point) => (
              <Circle
                key={point.at}
                cx={x(point.at)}
                cy={y(point.value)}
                r={point === chosen ? 4 : 2.5}
                fill={color}
                stroke={colors.background}
                strokeWidth={point === chosen ? 2 : 1}
              />
            ))}
            {words ? (
              <>
                <SvgText
                  x={LEFT}
                  y={HEIGHT - 2}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                >
                  {from}
                </SvgText>
                <SvgText
                  x={RIGHT}
                  y={HEIGHT - 2}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor="end"
                >
                  {to}
                </SvgText>
              </>
            ) : null}
          </Svg>
        </View>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row flex-wrap justify-between gap-x-3"
      >
        <Text variant="caption">
          {better === 'lower' ? '↑ Faster' : '↑ Higher'}
        </Text>
        {words ? null : (
          <Text variant="caption">
            {aim === undefined
              ? `${from} to ${to}`
              : `${from} to ${to}, your aim in green`}
          </Text>
        )}
      </View>
    </View>
  )
}
