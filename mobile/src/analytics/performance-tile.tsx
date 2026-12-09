import { Text, View } from 'react-native'

import { useChartColors } from '@/charts/colors'
import { Sparkline } from '@/charts/sparkline'

import type { Performance } from './performance'

const WEEK = 7 * 86_400_000

/** One measure of how fit the Athlete is, its latest value, how it moved, and its shape over the range; or why there is none. */
export function PerformanceTile({
  testID,
  label,
  performance,
  empty,
  rangeStart,
  weeks,
  sport,
}: {
  readonly testID: string
  readonly label: string
  readonly performance: Performance | undefined
  /** Said in place of a value, such as "No runs with heart rate in this range". */
  readonly empty: string
  readonly rangeStart: Date
  readonly weeks: number
  /** Whose colour the latest week's dot wears. */
  readonly sport: 'running' | 'cycling'
}) {
  const colors = useChartColors()
  // Drawn as a Stat is, with plain text, since a text role's own size and colour would fight these.
  const tile = 'flex-1 gap-0.5 rounded-lg bg-surface px-2.5 py-2.5'
  if (performance === undefined)
    return (
      <View
        testID={testID}
        accessible
        accessibilityLabel={`${label}. ${empty}.`}
        className={tile}
      >
        <Text className="font-sans text-xs text-muted">{label}</Text>
        <Text className="font-sans text-sm text-muted">{empty}</Text>
      </View>
    )
  const span = Math.max(weeks - 1, 1)
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={performance.spoken}
      className={`${tile} gap-1`}
    >
      <Text className="font-sans text-xs text-muted">{label}</Text>
      <Text className="font-sans text-xl font-semibold text-foreground">
        {performance.shown}
      </Text>
      {performance.change === undefined ? null : (
        <Text className="font-sans text-xs text-muted">
          {performance.change}
        </Text>
      )}
      <Sparkline
        color={sport === 'running' ? colors.run : colors.ride}
        points={performance.weeks.map((week) => ({
          at:
            Math.round((week.start.getTime() - rangeStart.getTime()) / WEEK) /
            span,
          value: week.value,
        }))}
      />
    </View>
  )
}
