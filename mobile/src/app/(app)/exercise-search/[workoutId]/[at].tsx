import { router, useLocalSearchParams } from 'expo-router'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { editsOf } from '@/strength/changes'
import { ExerciseSearch, whyNotFor } from '@/strength/exercise-search'
import {
  EXERCISE_MARK_TABLES,
  marksById,
  readMarkState,
} from '@/strength/marks'
import { baseOfExercises } from '@/strength/overlay'
import {
  EXERCISE_CHANGE_TABLES,
  factsOf,
  readChangeState,
} from '@/strength/rows'
import { editedOf, swapped } from '@/strength/sheet'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

/** The Athlete's whole Exercise List, to swap one exercise of a strength Workout for any of it. */
export default function ExerciseSearchScreen() {
  const { workoutId, at } = useLocalSearchParams<{
    workoutId: string
    at: string
  }>()
  const db = useDatabase()
  const state = useLiveQuery(readChangeState, EXERCISE_CHANGE_TABLES)
  const marks = useLiveQuery(readMarkState, EXERCISE_MARK_TABLES)
  const facts = factsOf(state, workoutId)
  const change = state.changes.find((each) => each.workoutId === workoutId)
  const edits =
    facts === undefined
      ? []
      : editsOf(
          facts.planned,
          change !== undefined && change.base === baseOfExercises(facts.planned)
            ? change
            : undefined
        )
  const swapping =
    facts === undefined ? undefined : editedOf(facts, edits)[Number(at)]
  return (
    <Screen title="Swap an exercise" back="Workout">
      {facts === undefined ||
      swapping === undefined ||
      state.list === undefined ? (
        <EmptyState
          title="Nothing to swap here"
          message="Your plan changed this workout since you opened it, or TrainWise is still reading your Hevy list."
        />
      ) : (
        <ExerciseSearch
          list={state.list.exercises}
          marks={marksById(marks)}
          whyNot={whyNotFor({
            minutes: facts.minutes,
            gymAccess: facts.context.gymAccess,
            inWorkout: editedOf(facts, edits).map(
              ({ exercise }) => exercise.exercise
            ),
          })}
          onChoose={(exercise) =>
            startChange(db, (write) => {
              write({
                name: 'changeWorkoutExercises',
                payload: {
                  workoutId,
                  exercises: swapped(edits, Number(at), exercise.id),
                },
              })
              router.back()
            })
          }
        />
      )}
    </Screen>
  )
}
