import type { ExplainActivity, PlannedWorkout } from '@repo/contracts'

import type { PhoneMatch } from '@/db/schema'
import { formatDuration } from '@/format/format'
import { daysBetween } from '@/plan/days'
import { workoutTitle } from '@/plan/workout'
import type { Sport } from '@/ui/sport'

export type Answer = ExplainActivity['answer']

/** A Workout the Athlete may say an Activity was done in place of. */
export interface Replaceable {
  readonly id: string
  readonly date: string
  readonly title: string
  readonly minutes: number | null
}

// TrainWise takes a Workout planned within a week either side of the Activity.
const WITHIN_DAYS = 7

/**
 * The Workout an unmatched Activity most likely stood in for: the nearest of
 * its Sport within a week that no other Activity counts as, the same day
 * first. A Goal Event is raced, never replaced.
 */
export const replaceableWorkout = (
  activity: { readonly sport: Sport; readonly day: string },
  workouts: readonly PlannedWorkout[],
  taken: ReadonlySet<string>
): Replaceable | undefined => {
  const near = workouts.flatMap((workout) => {
    if (
      workout.id === undefined ||
      workout.sport !== activity.sport ||
      workout.kind === 'goal-event' ||
      taken.has(workout.id)
    )
      return []
    const apart = Math.abs(daysBetween(activity.day, workout.date))
    return apart > WITHIN_DAYS ? [] : [{ workout, apart, id: workout.id }]
  })
  near.sort((a, b) =>
    a.apart === b.apart
      ? a.workout.date < b.workout.date
        ? -1
        : 1
      : a.apart - b.apart
  )
  const nearest = near[0]
  return nearest === undefined
    ? undefined
    : {
        id: nearest.id,
        date: nearest.workout.date,
        title: workoutTitle(nearest.workout, undefined),
        minutes: nearest.workout.minutes,
      }
}

const SESSION_WORDS: Readonly<Record<Sport, string>> = {
  running: 'run',
  cycling: 'ride',
  strength: 'strength session',
  mobility: 'mobility session',
}

/** "Thursday's endurance ride", a Workout named by its day. */
export const workoutOnDay = (workout: Replaceable, weekday: string): string =>
  `${weekday}'s ${workout.title.toLowerCase()}`

/** The three answers, as the Athlete picks one: in place of a Workout, when there is one to name, extra, or not training. */
export const answerChoices = (
  sport: Sport,
  replaceable:
    | { readonly workout: Replaceable; readonly weekday: string }
    | undefined
): readonly {
  readonly value: Answer
  readonly title: string
  readonly detail: string
}[] => [
  ...(replaceable === undefined
    ? []
    : [
        {
          value: 'replaced' as const,
          title: `It replaced ${workoutOnDay(replaceable.workout, replaceable.weekday)}`,
          detail: 'It counts as that workout, compared with what was planned.',
        },
      ]),
  {
    value: 'extra',
    title: `An extra ${SESSION_WORDS[sport]} on top`,
    detail: 'Kept as extra training beside your plan.',
  },
  {
    value: 'not-training',
    title: 'Commute or not training',
    detail: 'Still in your Fatigue, left out of how you followed your plan.',
  },
]

/** The sentence that asks, naming the day's own Workout of that Sport when there was one, so the Athlete sees why nothing matched. */
export const unmatchedQuestion = (
  activity: { readonly durationSeconds: number },
  sameDay:
    | { readonly workout: Replaceable; readonly weekday: string }
    | undefined
): string => {
  if (sameDay === undefined || sameDay.workout.minutes === null)
    return "This doesn't match anything planned. What was it?"
  const planned = sameDay.workout.minutes * 60
  const than = activity.durationSeconds > planned ? 'longer' : 'shorter'
  return `This doesn't match anything planned. ${sameDay.weekday} had ${sameDay.workout.title.toLowerCase()}, ${formatDuration(planned)}, and this was much ${than}. What was it?`
}

/** What the Athlete answered, in their words, for an Activity they already explained. */
export const answeredAs = (
  match: PhoneMatch,
  replaced: string | undefined
): string | undefined => {
  if (match.status === 'extra') return 'You said it was extra training.'
  if (match.status === 'not-training')
    return 'You said it was a commute or not training.'
  if (match.status === 'replaced')
    return replaced === undefined
      ? 'You said it replaced a planned workout.'
      : `You said it replaced ${replaced}.`
  return undefined
}
