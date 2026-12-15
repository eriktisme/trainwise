import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { describeGoalEvent } from '@/goal-events/describe'
import type { GoalEventRow } from '@/goal-events/rows'
import { useToday } from '@/time-off/today'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { rowLine, SURE_WORDS } from './describe'
import { SureChip } from './forecast-view'
import type { ForecastState } from './rows'

/**
 * One row per Goal Event, each opening its Forecast: the name, then the
 * range on the day with how sure, then when, how far and its Priority.
 */
export function ForecastRows({
  events,
  forecasts,
  from,
}: {
  readonly events: readonly GoalEventRow[]
  readonly forecasts: ReadonlyMap<string, ForecastState>
  /** The screen the rows sit on, which the Forecast links back to. */
  readonly from: string
}) {
  const today = useToday()
  return (
    <View>
      {events.map((event, index) => {
        const passed = event.date < today
        const line = passed
          ? {
              value: 'Passed',
              ranged: false,
              sure: undefined,
              spoken: 'Passed',
            }
          : rowLine(forecasts.get(event.id))
        const detail = `${describeGoalEvent(event)} · ${event.priority} race`
        return (
          <Pressable
            key={event.id}
            testID={`goal-event-${event.name}`}
            accessibilityRole="button"
            accessibilityLabel={[
              event.name,
              line.spoken,
              line.sure === undefined ? undefined : SURE_WORDS[line.sure],
              detail,
            ]
              .filter((part) => part !== undefined)
              .join(', ')}
            onPress={() =>
              router.push({
                pathname: '/forecast',
                params: { id: event.id, from },
              })
            }
            className={`min-h-11 flex-row items-center gap-3 py-3 active:opacity-70 ${index === events.length - 1 ? '' : 'border-b border-border'}`}
          >
            <View className="flex-1 gap-1">
              <Text className="font-medium">{event.name}</Text>
              <View className="flex-row flex-wrap items-center gap-2">
                {line.ranged ? (
                  <Text
                    variant="heading"
                    accessibilityRole="none"
                    className="tabular-nums"
                  >
                    {line.value}
                  </Text>
                ) : (
                  <Text tone="muted">{line.value}</Text>
                )}
                {line.sure === undefined ? null : <SureChip sure={line.sure} />}
              </View>
              <Text variant="caption">{detail}</Text>
            </View>
            <Icon name="forward" size={18} colorClassName="accent-muted" />
          </Pressable>
        )
      })}
    </View>
  )
}
