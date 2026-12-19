import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { hevyWords } from '@/strength/exercise-search'
import { MarkToggles } from '@/strength/mark-toggles'
import { EXERCISE_MARK_TABLES, readMarkState } from '@/strength/marks'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

const done = () => router.back()

/** Like or avoid one exercise of the Athlete's Hevy list, opened from Your exercises. */
export default function ExerciseMarkSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const db = useDatabase()
  const state = useLiveQuery(readMarkState, EXERCISE_MARK_TABLES)
  const listed = state.list?.exercises.find((each) => each.id === id)
  return (
    <View testID="exercise-mark" className="gap-4 bg-sheet px-4 pt-6 pb-4">
      {listed === undefined ? (
        <>
          <Text variant="heading">Not in your Hevy list</Text>
          <Text>This exercise left your Hevy list since you opened it.</Text>
        </>
      ) : (
        <>
          <View className="gap-1">
            <Text variant="heading" accessibilityRole="header">
              {listed.title}
            </Text>
            <Text variant="caption">
              {[listed.primaryMuscleGroup, listed.equipment]
                .map(hevyWords)
                .join('\u00a0· ')}
            </Text>
          </View>
          <Text>
            Like it to have it in your strength sessions, or avoid it to never
            have it planned. Your next draft takes it in.
          </Text>
          <MarkToggles
            db={db}
            state={state}
            hevyTemplateId={listed.id}
            testID="exercise-mark"
          />
        </>
      )}
      <Button testID="exercise-mark-done" label="Done" onPress={done} />
    </View>
  )
}
