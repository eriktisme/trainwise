import { Text, View } from 'react-native'
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg'

import { SPORTS, type WeekHours, weekReadout } from '@/analytics/hours'
import { formatDay } from '@/format/format'
import { Stacking } from '@/ui/stacking'
import type { Sport } from '@/ui/sport'

import { type ChartColors, useChartColors } from './colors'
import { niceAxis } from './scale'
import { useScrub } from './scrub'

const WIDTH = 288
const HEIGHT = 140
const LEFT = 28
const RIGHT = 288
const TOP = 8
const BOTTOM = 118
const GAP = 2
const MAX_BAR = 24
// The least a Sport's segment is drawn, so a short session still shows its colour.
const MIN_SEGMENT = 3

// Mobility keeps the muted grey, as everywhere a Sport has a colour.
const colorOf = (colors: ChartColors): Record<Sport, string> => ({
  running: colors.run,
  cycling: colors.ride,
  strength: colors.strength,
  mobility: colors.muted,
})

// A bar segment, rounded at its top only when it is the top of the bar.
const segment = (
  left: number,
  width: number,
  top: number,
  bottom: number,
  rounded: boolean
) => {
  const r = rounded ? Math.min(4, width / 2, bottom - top) : 0
  return [
    `M${left},${bottom}`,
    `V${top + r}`,
    r > 0 ? `Q${left},${top} ${left + r},${top}` : '',
    `H${left + width - r}`,
    r > 0 ? `Q${left + width},${top} ${left + width},${top + r}` : '',
    `V${bottom}`,
    'Z',
  ].join(' ')
}

/**
 * Hours each week as stacked bars, a segment per Sport in `SPORTS`' order
 * from the baseline up, with 2 points of background between segments.
 * Above it, the hours of this week, or of the week the person taps or drags
 * to; VoiceOver reads `label`, then that week, and swipes up and down a week
 * at a time.
 */
export function HoursChart({
  weeks,
  label,
  today,
  sports,
}: {
  readonly weeks: readonly WeekHours[]
  readonly label: string
  readonly today: Date
  /** The Sports the readout names, those trained in the range. */
  readonly sports: readonly Sport[]
}) {
  const colors = useChartColors()
  const fills = colorOf(colors)
  const slot = (RIGHT - LEFT) / Math.max(weeks.length, 1)
  const { index, touch, adjustable } = useScrub({
    count: weeks.length,
    width: WIDTH,
    step: 1,
    toIndex: (unit) => Math.floor((unit - LEFT) / slot),
  })
  const chosen = weeks[index]
  const first = weeks[0]
  if (chosen === undefined || first === undefined) return null
  const hours = weeks.map((week) => week.total / 3600)
  const axis = niceAxis(0, Math.max(1, ...hours), 3)
  const bar = Math.min(MAX_BAR, Math.max(2, slot - GAP))
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - axis.lo)) / (axis.hi - axis.lo)
  const readout = weekReadout(chosen, today, sports)

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityValue={{ text: readout }}
      {...adjustable}
      testID="hours-chart"
      className="gap-1"
    >
      <View
        testID="hours-readout"
        className="self-end rounded-md bg-foreground px-2 py-1.5"
      >
        <Text className="font-sans text-xs text-background">{readout}</Text>
      </View>
      {/* The whole height of the chart takes a touch, and a drag picks the nearest week, so a narrow bar is still easy to choose. */}
      <View
        {...touch}
        className="w-full"
        style={{ aspectRatio: WIDTH / HEIGHT }}
      >
        <View pointerEvents="none" className="size-full">
          <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            <Rect
              x={LEFT + slot * index}
              y={TOP}
              width={slot}
              height={BOTTOM - TOP}
              rx={3}
              fill={colors.border}
            />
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
            {/* At the accessibility text sizes the 10-point ticks cannot grow, so the table carries the values instead. */}
            <Stacking>
              {(stacked) =>
                stacked
                  ? null
                  : axis.ticks.map((tick) => (
                      <SvgText
                        key={`tick-${tick}`}
                        x={0}
                        y={y(tick) + 3.5}
                        fontSize={10}
                        fontFamily="Inter"
                        fill={colors.muted}
                      >
                        {`${tick} h`}
                      </SvgText>
                    ))
              }
            </Stacking>
            {weeks.map((week, at) => {
              const left = LEFT + slot * at + (slot - bar) / 2
              const parts = SPORTS.filter((sport) => week.seconds[sport] > 0)
              let bottom = BOTTOM
              return parts.map((sport, part) => {
                const last = part === parts.length - 1
                const height = Math.max(
                  MIN_SEGMENT,
                  BOTTOM - y(week.seconds[sport] / 3600)
                )
                const from = bottom
                const top = from - height
                bottom = top - GAP
                return (
                  <Path
                    key={`${week.start.getTime()}-${sport}`}
                    d={segment(left, bar, top, from, last)}
                    fill={fills[sport]}
                  />
                )
              })
            })}
            <SvgText
              x={LEFT}
              y={HEIGHT - 4}
              fontSize={10}
              fontFamily="Inter"
              fill={colors.muted}
            >
              {formatDay(first.start, today)}
            </SvgText>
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
      </View>
      <Stacking>
        {(stacked) =>
          stacked ? (
            <Text className="font-sans text-xs text-muted">
              Every value is in the table.
            </Text>
          ) : null
        }
      </Stacking>
    </View>
  )
}
