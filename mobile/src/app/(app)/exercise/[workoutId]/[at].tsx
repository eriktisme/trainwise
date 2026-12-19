import { useLocalSearchParams } from 'expo-router'

import { ExerciseSheet } from '@/strength/exercise-sheet'

/** One exercise of a strength Workout, opened from its row. */
export default function ExerciseRoute() {
  const { workoutId, at } = useLocalSearchParams<{
    workoutId: string
    at: string
  }>()
  return <ExerciseSheet workoutId={workoutId} at={Number(at)} />
}
