import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents } from '@/db/schema'
import { describeGoalEvent } from '@/goal-events/describe'
import { readGoalEvents } from '@/goal-events/rows'
import { ChangesNotice } from '@/outbox/changes-notice'
import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { updateNow } from '@/update/background'

const TABLES = [goalEvents]

const add = () => router.push('/goal-event')

/** The Athlete's Goal Events, soonest first, each opening to change or remove it. */
export default function GoalEvents() {
  const events = useLiveQuery(readGoalEvents, TABLES)
  const db = useDatabase()
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)

  return (
    <View testID="goal-events" className="flex-1 bg-background">
      <Screen
        title="Goal events"
        back="Home"
        refresh={{ onRefresh: () => startTransition(refresh), refreshing }}
      >
        <Text variant="caption">
          The events you are training for. Your season plan is built around
          them.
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
            <View>
              {events.map((event) => (
                <ListRow
                  key={event.id}
                  testID={`goal-event-${event.name}`}
                  title={event.name}
                  detail={describeGoalEvent(event)}
                  value={`Priority ${event.priority}`}
                  onPress={() =>
                    router.push({
                      pathname: '/goal-event',
                      params: { id: event.id },
                    })
                  }
                />
              ))}
            </View>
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
