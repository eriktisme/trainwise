import { router } from 'expo-router'
import { View } from 'react-native'

import { describeGoalEvent } from '@/goal-events/describe'
import type { GoalEventRow } from '@/goal-events/rows'
import { useToday } from '@/time-off/today'
import { ListRow } from '@/ui/list-row'

import { rowLine } from './describe'
import type { ForecastState } from './rows'

/** One row per Goal Event with its Priority and its range on the day, each opening its Forecast. */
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
      {events.map((event) => {
        const line =
          event.date < today
            ? { value: 'Passed', sure: undefined, spoken: 'Passed' }
            : rowLine(forecasts.get(event.id))
        const detail = [
          describeGoalEvent(event),
          `Priority ${event.priority}`,
          line.sure,
        ]
          .filter((part) => part !== undefined)
          .join(' · ')
        return (
          <ListRow
            key={event.id}
            testID={`goal-event-${event.name}`}
            title={event.name}
            detail={detail}
            value={line.value}
            accessibilityLabel={`${event.name}, ${detail}, ${line.spoken}`}
            onPress={() =>
              router.push({
                pathname: '/forecast',
                params: { id: event.id, from },
              })
            }
          />
        )
      })}
    </View>
  )
}
