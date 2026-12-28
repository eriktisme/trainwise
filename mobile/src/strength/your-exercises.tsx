import type { ExerciseMarkKind } from '@repo/contracts'
import { isStrength } from '@repo/strength'
import { router } from 'expo-router'
import { View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { saveChange } from '@/outbox/send'
import { useHevy } from '@/providers/hevy'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import { ExerciseSearch } from './exercise-search'
import {
  allAvoided,
  EXERCISE_MARK_TABLES,
  marksById,
  type MarkState,
  readMarkState,
} from './marks'

function Marked({
  state,
  kind,
  muted,
}: {
  readonly state: MarkState
  readonly kind: ExerciseMarkKind
  readonly muted: boolean
}) {
  const db = useDatabase()
  const marked = state.marks.filter(({ mark }) => mark === kind)
  return (
    <View testID={`your-exercises-${kind}`}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        {kind === 'like' ? 'You like' : 'You avoid'}
      </Text>
      {marked.length === 0 ? (
        <Text variant="caption" className="py-3">
          {kind === 'like'
            ? 'None yet. Your sessions hold what TrainWise picks.'
            : 'None yet.'}
        </Text>
      ) : (
        marked.map(({ hevyTemplateId, title }, index) => (
          <ListRow
            key={hevyTemplateId}
            testID={`your-exercises-${kind}-${index}`}
            title={title}
            ends="action"
            hint="Takes your mark off it"
            accessibilityLabel={`${title}. Take your mark off`}
            detail={
              muted ? 'Kept until you connect Hevy' : 'Tap to take it off'
            }
            onPress={() =>
              startChange(db, () =>
                saveChange(db, {
                  name: 'markExercise',
                  payload: { hevyTemplateId, mark: null },
                })
              )
            }
            last={index === marked.length - 1}
          />
        ))
      )}
    </View>
  )
}

/**
 * The exercises of the Athlete's Hevy list they like and avoid: TrainWise
 * puts the ones they like in their strength sessions and never plans the
 * ones they avoid. Their next draft takes in each change.
 */
export function YourExercises() {
  const state = useLiveQuery(readMarkState, EXERCISE_MARK_TABLES)
  const hevy = useHevy()
  const muted =
    hevy.state.status === 'not connected' || hevy.state.status === 'lost'
  const without = allAvoided(state)
  return (
    <View className="gap-6">
      {muted ? (
        <Text testID="your-exercises-muted" tone="caution">
          Hevy is not connected, so your plan uses none of these. They are kept
          for when you connect it again.
        </Text>
      ) : null}
      <Marked state={state} kind="like" muted={muted} />
      <Marked state={state} kind="avoid" muted={muted} />
      {without.length === 0 ? null : (
        <Text testID="your-exercises-all-avoided" tone="caution">
          {`You avoid every ${without.join(' and every ')} exercise in your Hevy list, so your strength sessions train none.`}
        </Text>
      )}
      {state.list === undefined ? (
        <Text testID="your-exercises-reading" variant="caption">
          {muted
            ? 'Connect Hevy to choose from your exercise list.'
            : 'TrainWise is still reading your Hevy list. You can choose from it once it has.'}
        </Text>
      ) : (
        <ExerciseSearch
          list={state.list.exercises}
          whyNot={(exercise) =>
            isStrength(exercise)
              ? undefined
              : 'Cardio or counted in distance, so never in a strength session'
          }
          marks={marksById(state)}
          onChoose={(exercise) => router.push(`/exercise-mark/${exercise.id}`)}
        />
      )}
    </View>
  )
}
