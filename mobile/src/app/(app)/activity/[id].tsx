import { eq } from 'drizzle-orm'
import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import {
  activityEffect,
  activityEyebrow,
  activityFacts,
} from '@/activities/detail'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, updateState } from '@/db/schema'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { Screen } from '@/ui/screen'
import { Stat, StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'

const TABLES = [activities]
const UPDATE_TABLES = [updateState]

const readUpdate = (db: Database) => db.select().from(updateState).get()

/** One Activity: what the device measured, and what it did to Fitness and Fatigue. */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const read = (db: Database) =>
    db.select().from(activities).where(eq(activities.id, id)).get()
  const activity = useLiveQuery(read, TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)

  if (activity === undefined) {
    const state = screenState(false, update)
    return (
      <Screen title="Activity" back="Home">
        <NotYet
          state={state === 'ready' ? 'empty' : state}
          empty={{
            title: 'This Activity is not on this phone',
            message:
              'It may have been removed in Intervals.icu. Your other Activities are on Home.',
          }}
        />
      </Screen>
    )
  }

  const effect = activityEffect(activity)
  return (
    <Screen
      title={activity.name}
      eyebrow={activityEyebrow(activity)}
      back="Home"
    >
      <View testID="activity-facts">
        <StatGrid columns={2}>
          {activityFacts(activity).map((fact) => (
            <Stat key={fact.label} label={fact.label} value={fact.value} />
          ))}
        </StatGrid>
      </View>
      {effect === undefined ? null : (
        <View className="gap-1.5">
          <Text variant="heading">What it means</Text>
          <Text accessibilityLabel={effect.spoken}>{effect.shown}</Text>
          <Text variant="caption">
            What this Activity's Training Load added to your Fitness and Fatigue
            on the day.
          </Text>
        </View>
      )}
    </Screen>
  )
}
