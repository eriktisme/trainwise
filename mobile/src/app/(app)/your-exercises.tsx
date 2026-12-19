import { Screen } from '@/ui/screen'
import { YourExercises } from '@/strength/your-exercises'

/** The exercises of the Athlete's Hevy list they like and avoid, from What you train. */
export default function YourExercisesScreen() {
  return (
    <Screen title="Your exercises" back="What you train">
      <YourExercises />
    </Screen>
  )
}
