import { compare } from '../domain/comparison'
import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import { addDays } from '../domain/matching'
import type { WorkoutsPlanned } from '../domain/workout'
import type { AthletesMatches } from './ports'

export interface ExplainPorts {
  readonly matches: AthletesMatches
  readonly workoutsPlanned: WorkoutsPlanned
}

/** What the Athlete says an unmatched Activity was. */
export type Explanation =
  | {
      readonly activityId: string
      readonly answer: 'replaced'
      readonly workoutId: string
    }
  | { readonly activityId: string; readonly answer: 'extra' | 'not-training' }

// A Workout moved by a few days is still that Workout; one further off is another week's.
const REPLACES_WITHIN_DAYS = 7

/*
 * Files an Activity that matched no Workout as the Athlete says: done in
 * place of a Workout, extra training, or not training at all. They may
 * change their answer, and sending the same one twice changes nothing. An
 * Activity matched without asking, or on a day no Season Plan covers, has
 * nothing to answer.
 */
export const explainActivity = async (
  ports: ExplainPorts,
  explanation: Explanation
): Promise<MatchAnswer> => {
  const activity = await ports.matches.activity(explanation.activityId)
  if (activity === null) return refused('activity not found')
  if (activity.match === null || activity.match.status === 'matched')
    return refused('activity not waiting')
  if (explanation.answer !== 'replaced') {
    await ports.matches.save(
      new Map([[activity.id, { status: explanation.answer }]])
    )
    return ACCEPTED
  }
  const days = await ports.workoutsPlanned(
    addDays(activity.day, -REPLACES_WITHIN_DAYS),
    addDays(activity.day, REPLACES_WITHIN_DAYS)
  )
  const workout = days
    .flatMap((day) => day.workouts)
    .find((each) => each.id === explanation.workoutId)
  if (workout === undefined) return refused('workout not found')
  const doneAs = await ports.matches.doneAs(workout.id)
  if (doneAs !== null && doneAs !== activity.id)
    return refused('workout already done')
  await ports.matches.save(
    new Map([
      [
        activity.id,
        {
          status: 'replaced',
          workoutId: workout.id,
          workoutDate: workout.date,
          comparison: compare(workout, activity),
        },
      ],
    ])
  )
  await ports.matches.unmarkMissed(workout.id)
  return ACCEPTED
}
