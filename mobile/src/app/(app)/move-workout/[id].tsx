import { useLocalSearchParams } from 'expo-router'

import { MoveSheet } from '@/plan/move-sheet'

/** The days one Workout may move to, and the ways to change it on its own day, opened from the Workout, a hold or VoiceOver. */
export default function MoveWorkoutRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <MoveSheet workoutId={id} />
}
