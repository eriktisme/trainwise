import { View } from 'react-native'
import Svg, { Circle, Rect } from 'react-native-svg'

import { useChartColors } from '@/charts/colors'
import { Text } from '@/ui/text'

/** A time on the axis, from 0 at its fast end to 1 at its slow end, with its time and name. */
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

interface RaceResultBarProps {
  readonly result: number
  readonly band:
    | { readonly from: number; readonly to: number; readonly words: string }
    | undefined
  readonly marks: readonly ResultMark[]
  readonly label: string
  readonly testID?: string
}

/**
 * A race result on one time axis, faster to the left: the Forecast's range
 * on the day as a band, each Target as a tick, and the result as a dot. Under
 * it one row names them, the Forecast on the left and the Targets, in
 * their order, on the right, wrapping at the larger text sizes. VoiceOver reads `label`, which
 * says all of it in words.
 */
export function RaceResultBar({
  result,
  band,
  marks,
  label,
  testID,
}: RaceResultBarProps) {
  const colors = useChartColors()
  const x = (at: number) => at * WIDTH
  return (
    <View className="gap-3">
      <View
        testID={testID}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        className="w-full"
        style={{ aspectRatio: WIDTH / BAR }}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${BAR}`}>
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
        </Svg>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row flex-wrap justify-between gap-x-4 gap-y-1"
      >
        {band === undefined ? null : (
          <Named name="Forecast" time={band.words} />
        )}
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {marks.map((mark) => (
            <Named key={mark.role} name={mark.role} time={mark.time} />
          ))}
        </View>
      </View>
    </View>
  )
}

function Named({
  name,
  time,
}: {
  readonly name: string
  readonly time: string
}) {
  return (
    <Text variant="caption">
      {`${name} `}
      <Text variant="caption" tone="foreground" className="font-semibold">
        {time}
      </Text>
    </Text>
  )
}
