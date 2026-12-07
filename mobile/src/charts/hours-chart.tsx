import { View } from 'react-native'
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg'

import { SPORTS, type WeekHours } from '@/analytics/hours'
import type { Sport } from '@/ui/sport'

import { type ChartColors, useChartColors } from './colors'
import { niceAxis } from './scale'

const WIDTH = 288
const HEIGHT = 140
const LEFT = 28
const RIGHT = 288
const TOP = 8
const BOTTOM = 118
const GAP = 2
const MAX_BAR = 24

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
 */
export function HoursChart({
  weeks,
  label,
}: {
  readonly weeks: readonly WeekHours[]
  readonly label: string
}) {
  const colors = useChartColors()
  const fills = colorOf(colors)
  const hours = weeks.map((week) => week.total / 3600)
  const axis = niceAxis(0, Math.max(1, ...hours), 3)
  const slot = (RIGHT - LEFT) / Math.max(weeks.length, 1)
  const bar = Math.min(MAX_BAR, Math.max(2, slot - GAP))
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - axis.lo)) / (axis.hi - axis.lo)

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID="hours-chart"
      className="w-full"
      style={{ aspectRatio: WIDTH / HEIGHT }}
    >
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
            {`${tick} h`}
          </SvgText>
        ))}
        {weeks.map((week, index) => {
          const left = LEFT + slot * index + (slot - bar) / 2
          const parts = SPORTS.filter((sport) => week.seconds[sport] > 0)
          let base = 0
          return parts.map((sport, at) => {
            const from = base
            base += week.seconds[sport] / 3600
            const bottom = y(from) - (at === 0 ? 0 : GAP / 2)
            const top = y(base) + (at === parts.length - 1 ? 0 : GAP / 2)
            if (bottom - top <= 0) return null
            return (
              <Path
                key={`${week.start.getTime()}-${sport}`}
                d={segment(left, bar, top, bottom, at === parts.length - 1)}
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
          {`${weeks.length} weeks ago`}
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
  )
}
