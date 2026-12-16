import { View } from 'react-native'
import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg'

import { useChartColors } from '@/charts/colors'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

/** A time on the axis, from 0 at its fast end to 1 at its slow end, named in two short lines. */
export interface ResultMark {
  readonly at: number
  /** "1 h 45". */
  readonly time: string
  /** "Target". */
  readonly role: string
}

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const BAR = 40
const LANE = 30
// About how wide a character of the 11-unit labels is, to keep two labels apart.
const CHARACTER = 6.2

interface Label extends ResultMark {
  readonly strong: boolean
}

// Each label on the first line it fits beside the ones already placed, nearest first.
const lanesOf = (labels: readonly Label[]) => {
  const ends: number[] = []
  const ordered = [...labels]
  ordered.sort((a, b) => a.at - b.at)
  return ordered.map((label) => {
    const width = Math.max(label.time.length, label.role.length) * CHARACTER + 8
    const x = Math.min(Math.max(label.at * WIDTH, width / 2), WIDTH - width / 2)
    const lane = ends.findIndex((end) => end <= x - width / 2)
    const placed = lane === -1 ? ends.length : lane
    ends[placed] = x + width / 2
    return { ...label, x, lane: placed }
  })
}

/**
 * A race result on one time axis, faster to the left: the Forecast's range
 * on the day as a band, each Target as a tick, and the result as a dot,
 * each named under it. VoiceOver reads `label`, which says all of it in
 * words, and at the accessibility text sizes the names follow in words.
 */
export function RaceResultBar(props: RaceResultBarProps) {
  // At the accessibility text sizes the 11-point names cannot grow, so they follow in words.
  return <Stacking>{(words) => <Bar {...props} words={words} />}</Stacking>
}

interface RaceResultBarProps {
  readonly result: number
  readonly band:
    | { readonly from: number; readonly to: number; readonly words: string }
    | undefined
  readonly marks: readonly ResultMark[]
  readonly label: string
  readonly testID?: string
}

function Bar({
  result,
  band,
  marks,
  label,
  testID,
  words,
}: RaceResultBarProps & { readonly words: boolean }) {
  const colors = useChartColors()
  const labels = lanesOf([
    ...(band === undefined
      ? []
      : [
          {
            at: (band.from + band.to) / 2,
            time: band.words,
            role: 'Forecast',
            strong: true,
          },
        ]),
    ...marks.map((mark) => ({ ...mark, strong: false })),
  ])
  const lanes = words ? 0 : Math.max(0, ...labels.map(({ lane }) => lane + 1))
  const height = BAR + LANE * lanes
  const x = (at: number) => at * WIDTH
  return (
    <View className="gap-2">
      <View
        testID={testID}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        className="w-full"
        style={{ aspectRatio: WIDTH / height }}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${height}`}>
          <Rect
            x={0}
            y={18}
            width={WIDTH}
            height={4}
            rx={2}
            fill={colors.surface}
          />
          {band === undefined ? null : (
            <Rect
              x={x(band.from)}
              y={14}
              width={Math.max(x(band.to) - x(band.from), 12)}
              height={12}
              rx={6}
              fill={colors.band}
            />
          )}
          {marks.map((mark) => (
            <Rect
              key={`tick-${mark.role}`}
              x={x(mark.at) - 1}
              y={8}
              width={2}
              height={24}
              fill={colors.muted}
            />
          ))}
          <Circle
            cx={Math.min(Math.max(x(result), 16), WIDTH - 16)}
            cy={20}
            r={14.5}
            fill={colors.foreground}
            stroke={colors.background}
            strokeWidth={3}
          />
          {words
            ? null
            : labels.flatMap((each) => {
                const y = BAR + LANE * each.lane + 10
                const fill = each.strong ? colors.foreground : colors.muted
                return [
                  <SvgText
                    key={`time-${each.role}`}
                    x={each.x}
                    y={y}
                    fontSize={11}
                    fontFamily="Inter"
                    fill={fill}
                    textAnchor="middle"
                  >
                    {each.time}
                  </SvgText>,
                  <SvgText
                    key={`role-${each.role}`}
                    x={each.x}
                    y={y + 14}
                    fontSize={11}
                    fontFamily="Inter"
                    fill={fill}
                    textAnchor="middle"
                  >
                    {each.role}
                  </SvgText>,
                ]
              })}
        </Svg>
      </View>
      {words ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="gap-0.5"
        >
          {labels.map((each) => (
            <Text key={each.role} variant="caption">
              {`${each.role}: ${each.time}`}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}
