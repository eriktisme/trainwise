import { View } from 'react-native'

import { rangeLayout } from './range'

interface RangeBarProps {
  readonly low: number
  readonly high: number
  readonly value: number
  /** What VoiceOver reads: the value, the range and where it sits, in words. */
  readonly label: string
  /** A value from an earlier day, drawn as a ring, since it is shown but not counted. */
  readonly hollow?: boolean
  readonly testID?: string
}

/**
 * A Usual Range as a band with darker edges and today's value as a mark on
 * one line, so where the value sits shows at a glance. It never relies on
 * colour: the mark's place says it, and the words beside it say it again.
 */
export function RangeBar({
  low,
  high,
  value,
  label,
  hollow = false,
  testID,
}: RangeBarProps) {
  const { from, to, at } = rangeLayout(low, high, value)
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="h-6 justify-center"
    >
      <View className="h-0.5 rounded-full bg-border" />
      <View
        className="absolute h-2.5 rounded-full border border-muted bg-band"
        style={{ left: `${from}%`, width: `${to - from}%` }}
      />
      <View
        className={`absolute -ml-2 size-4 rounded-full border-2 ${hollow ? 'border-muted bg-background' : 'border-background bg-foreground'}`}
        style={{ left: `${at}%` }}
      />
    </View>
  )
}
