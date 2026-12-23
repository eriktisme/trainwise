import { exercisesFor } from './exercises'
import type { PlanInput } from './inputs'
import { loadOf, STRENGTH_FACTOR } from './intensity'
import type { Reason, StrengthWorkout } from './plan'
import { withPreferences } from './preferences'
import { type TemplateName, TEMPLATES } from './templates'

/** A strength Workout as another Template on its day, with the Athlete's likes and avoids honoured again, and why. */
export const asTemplate = (
  input: PlanInput,
  workout: StrengthWorkout,
  template: TemplateName,
  why: Reason
): StrengthWorkout => {
  const { shape } = TEMPLATES[template]
  if (shape.kind !== 'strength') return workout
  const history = input.strengthHistory ?? []
  const preferred = withPreferences(
    exercisesFor(shape.exercises, history),
    shape.minutes,
    {
      preferences: input.exercisePreferences,
      gymAccess: input.availability.gymAccess,
      history,
    }
  )
  return {
    ...workout,
    template,
    minutes: shape.minutes,
    trainingLoad: Math.round(loadOf(shape.minutes, STRENGTH_FACTOR)),
    exercises: preferred.exercises,
    reasons: [
      ...workout.reasons.filter(
        ({ code }) => code !== 'exercise-liked' && code !== 'exercise-avoided'
      ),
      why,
      ...preferred.reasons,
    ],
  }
}
