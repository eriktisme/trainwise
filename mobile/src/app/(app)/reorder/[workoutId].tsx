import { useLocalSearchParams } from 'expo-router'

import { useLiveQuery } from '@/db/live-query'
import { editsOf } from '@/strength/changes'
import { baseOfExercises } from '@/strength/overlay'
import { Reorder } from '@/strength/reorder'
import {
  EXERCISE_CHANGE_TABLES,
  factsOf,
  readChangeState,
} from '@/strength/rows'
import { editedOf } from '@/strength/sheet'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

/** A strength Workout's exercises, to put in another order. */
export default function ReorderScreen() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>()
  const state = useLiveQuery(readChangeState, EXERCISE_CHANGE_TABLES)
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
  const edited = facts === undefined ? [] : editedOf(facts, edits)
  return (
    <Screen title="Reorder" back="Workout">
      {facts === undefined || edited.length < 2 ? (
        <EmptyState
          title="Nothing to reorder"
          message="Your plan changed this workout since you opened it."
        />
      ) : (
        <Reorder
          workoutId={workoutId}
          planned={facts.planned}
          edits={edits}
          edited={edited}
        />
      )}
    </Screen>
  )
}
