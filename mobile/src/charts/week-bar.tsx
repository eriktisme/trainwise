import { Text, View } from 'react-native'

import { SPORTS, type WeekHours } from '@/analytics/hours'
import { formatDuration } from '@/format/format'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'

/**
 * One week split by Sport: a thin bar whose parts are each Sport's share of
 * the time, and under it each Sport by name with its time, in the same order.
 */
export function WeekBar({
  week,
  of,
}: {
  readonly week: WeekHours
  /** The seconds planned, so the bar's rest stands for what is still to do. */
  readonly of?: number
}) {
  const left = Math.max(0, (of ?? 0) - week.total)
  const parts = SPORTS.filter((sport) => week.seconds[sport] > 0)
  const words = parts
    .map(
      (sport) => `${sportLabel[sport]} ${formatDuration(week.seconds[sport])}`
    )
    .join(' · ')
  return (
    <View className="gap-2.5">
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-2 flex-row gap-0.5 overflow-hidden rounded-full"
      >
        {parts.map((sport) => (
          <View
            key={sport}
            className={`h-2 ${SPORT_FILLS[sport]}`}
            style={{ flex: week.seconds[sport] }}
          />
        ))}
        {left === 0 ? null : (
          <View className="h-2 bg-surface" style={{ flex: left }} />
        )}
      </View>
      <View
        accessible
        accessibilityLabel={words}
        className="flex-row flex-wrap gap-x-3 gap-y-1"
      >
        {parts.map((sport) => (
          <View key={sport} className="flex-row items-center gap-1.5">
            <View className={`size-2 rounded-full ${SPORT_FILLS[sport]}`} />
            <Text className="font-sans text-xs text-muted">
              {`${sportLabel[sport]} ${formatDuration(week.seconds[sport])}`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}
