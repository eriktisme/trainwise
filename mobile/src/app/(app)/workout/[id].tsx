import { useLocalSearchParams } from 'expo-router'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { workoutTitle } from '@/plan/workout'
import {
  findWorkout,
  stepsOf,
  watchLine,
  workoutEyebrow,
} from '@/plan/workout-detail'
import { WorkoutView } from '@/plan/workout-view'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { Screen } from '@/ui/screen'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'

const UPDATE_TABLES = [updateState]

const readUpdate = (db: Database) => db.select().from(updateState).get()

/** One Workout of the Season Plan, opened from its day on the Week, read from the phone so it opens offline. */
export default function WorkoutScreen() {
  const { id, version } = useLocalSearchParams<{
    id: string
    version?: string
  }>()
  const db = useDatabase()
  const today = useToday()
  const { current, draft } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)

  // The same Workout can sit in the current plan and the Draft, so the Version it was opened from goes first.
  const versions = [current, draft].filter((each) => each !== undefined)
  versions.sort((a, b) => Number(b.id === version) - Number(a.id === version))
  const found = versions
    .map((each) => {
      const inVersion = findWorkout(each, id)
      return inVersion === undefined
        ? undefined
        : { ...inVersion, version: each }
    })
    .find((each) => each !== undefined)

  if (found === undefined) {
    const retry = () => void updateNow(db)
    const state = screenState(versions.length > 0, update)
    return (
      <Screen title="Workout" back="Week">
        {state === 'loading' ? (
          <LoadingState label="Bringing in your season plan" />
        ) : state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring in your season plan. After that it stays on this phone."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <ErrorState
            title="Your season plan did not come in"
            message="TrainWise could not reach its server. Trying again usually works."
            onRetry={retry}
          />
        ) : (
          <EmptyState
            title="This workout is no longer in your plan"
            message="Your season plan changed since this workout was planned. The Week on the Plan tab shows what is planned now."
          />
        )}
      </Screen>
    )
  }

  const { workout, week, version: from } = found
  return (
    <Screen
      title={workoutTitle(workout, undefined)}
      eyebrow={workoutEyebrow(workout, today)}
      back="Week"
    >
      <WorkoutView
        workout={workout}
        // The phone does not keep a Version's steps yet, so it shows the main set alone.
        steps={stepsOf(workout, {})}
        week={week}
        // Only an approved plan goes to the watch.
        watch={from === current ? watchLine(workout) : undefined}
      />
    </Screen>
  )
}
