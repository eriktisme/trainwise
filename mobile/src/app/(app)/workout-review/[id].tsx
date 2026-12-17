import { useLocalSearchParams } from 'expo-router'

import { WorkoutReviewSheet } from '@/workout-reviews/workout-reviews'

/** The Coach's Workout Review of one Activity, by its ID, from Waiting for you, the Activity or a Notification. */
export default function WorkoutReviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <WorkoutReviewSheet activityId={id} />
}
