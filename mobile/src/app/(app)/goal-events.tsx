import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { ForecastRows } from '@/forecast/forecast-rows'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { ChangesNotice } from '@/outbox/changes-notice'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { updateNow } from '@/update/background'

/** The Athlete's Goal Events, soonest first, each with its range on the day and opening its Forecast. */
export default function GoalEvents() {
  const { from } = useLocalSearchParams<{
    /** The screen this one was opened from, named in the link back. */
    from?: string
  }>()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const db = useDatabase()
  const add = () => startChange(db, () => router.push('/goal-event'))
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)

  return (
    <View testID="goal-events" className="flex-1 bg-background">
      <Screen
        title="Goal events"
        back={from ?? 'Plan'}
        refresh={{ onRefresh: () => startTransition(refresh), refreshing }}
      >
        <Text variant="caption">
          The events you are training for, each with its likely range on the
          day. Your season plan is built around them.
        </Text>
        <ChangesNotice />
        {events.length === 0 ? (
          <EmptyState
            title="No goal events yet"
            message="Add the event you are training for, and TrainWise plans your season around it."
            action={{ label: 'Add a goal event', onPress: add }}
          />
        ) : (
          <>
            <ForecastRows
              events={events}
              forecasts={forecasts}
              from="Goal events"
            />
            <Button
              testID="add-goal-event"
              label="Add a goal event"
              onPress={add}
              variant="outline"
            />
          </>
        )}
      </Screen>
    </View>
  )
}
