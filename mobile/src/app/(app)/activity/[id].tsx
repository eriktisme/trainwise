import { eq } from 'drizzle-orm'
import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import {
  activityEffect,
  activityEyebrow,
  activityFacts,
} from '@/activities/detail'
import { LOADS_PENDING } from '@/condition/training'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { activities, updateState } from '@/db/schema'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { Screen } from '@/ui/screen'
import { Stat, StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'

const TABLES = [activities]
const UPDATE_TABLES = [updateState]

const readUpdate = (db: Database) => db.select().from(updateState).get()

const readActivity = (db: Database, id: string) =>
  db.select().from(activities).where(eq(activities.id, id)).get()

// One reader for each id, made once outside render, as useLiveQuery asks.
const readers = new Map<
  string,
  (db: Database) => ReturnType<typeof readActivity>
>()
const readerOf = (id: string) => {
  const known = readers.get(id)
  if (known !== undefined) return known
  const read = (db: Database) => readActivity(db, id)
  readers.set(id, read)
  return read
}

/** One Activity: what the device measured, and what it did to Fitness and Fatigue. */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const activity = useLiveQuery(readerOf(id), TABLES)
  const today = useToday()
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
      eyebrow={activityEyebrow(activity, today)}
      back="Home"
    >
      <View testID="activity-facts">
        <StatGrid columns={2}>
          {activityFacts(activity).map((fact) => (
            <Stat key={fact.label} label={fact.label} value={fact.value} />
          ))}
        </StatGrid>
      </View>
      {activity.trainingLoad === null ? (
        <View className="gap-1.5">
          <Text variant="heading">What it means</Text>
          <Text testID="loads-pending" variant="caption">
            {LOADS_PENDING}
          </Text>
        </View>
      ) : null}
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
