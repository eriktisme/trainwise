import {
  closestExercise,
  closestExercises,
  EXERCISES,
  isStrengthKey,
  type ListedExercise,
  listedOf,
  prescriptionOf,
  sizedFor,
} from '@repo/strength'

import { exercisesFor, weightFor } from './exercises'
import type { StrengthHistory } from './inputs'
import { type Exercise, type Reason, reason } from './plan'

/** The exercises of the Athlete's Exercise List they like and avoid, as Hevy lists each. */
export interface ExercisePreferences {
  readonly liked: readonly ListedExercise[]
  readonly avoided: readonly ListedExercise[]
}

const keyOf = (exercise: Exercise) => exercise.sizedFrom ?? exercise.exercise

const likedExercise = (
  liked: ListedExercise,
  minutes: number,
  history: StrengthHistory
): Exercise | null => {
  const sized = sizedFor(liked, minutes)
  if (sized === null) return null
  const { exercise, name, sets, set, eachSide, restSeconds, sizedFrom } = sized
  return {
    exercise,
    name,
    hevyTemplateId: liked.hevyTemplateId,
    sets: Array.from({ length: sets }, () => set),
    eachSide,
    restSeconds,
    weight: sized.weighted ? weightFor(exercise, set, history) : null,
    ...(sizedFrom === undefined ? {} : { sizedFrom }),
  }
}

/** Whether a jump may take the split squat's place: not for an Athlete who avoids it, or likes the split squat or one closest to it. */
export const takesJump = (
  preferences: ExercisePreferences | undefined
): boolean =>
  preferences === undefined ||
  (preferences.avoided.every(
    ({ hevyTemplateId }) =>
      hevyTemplateId !== EXERCISES['jump-squat'].hevyTemplateId
  ) &&
    preferences.liked.every(
      (liked) => closestExercise(liked) !== 'split-squat'
    ))

/**
 * A strength session's Exercises with the Athlete's likes and avoids
 * honoured: a liked exercise takes the place of its closest catalogue
 * Exercise, sized from it, and an avoided one is never planned, replaced by
 * the closest catalogue Exercise not avoided and not already in the session,
 * with weights only with a gym, or left out when none is. Each says why.
 */
export const withPreferences = (
  planned: readonly Exercise[],
  minutes: number,
  {
    preferences,
    gymAccess,
    history,
  }: {
    readonly preferences: ExercisePreferences | undefined
    readonly gymAccess: boolean
    readonly history: StrengthHistory
  }
): { readonly exercises: Exercise[]; readonly reasons: Reason[] } => {
  if (
    preferences === undefined ||
    (preferences.liked.length === 0 && preferences.avoided.length === 0)
  )
    return { exercises: [...planned], reasons: [] }
  const avoided = new Set(
    preferences.avoided.map((each) => each.hevyTemplateId)
  )
  const isAvoided = (hevyTemplateId: string | null) =>
    hevyTemplateId !== null && avoided.has(hevyTemplateId)
  const exercises: Exercise[] = []
  const reasons: Reason[] = []
  const used = new Set<string>()
  const holds = (key: string) =>
    exercises.some((each) => keyOf(each) === key || each.exercise === key) ||
    planned.some((each) => each.exercise === key)
  for (const each of planned) {
    const key = keyOf(each)
    const like = preferences.liked.find(
      (liked) =>
        !used.has(liked.hevyTemplateId) && closestExercise(liked) === key
    )
    const swapped =
      like === undefined || like.hevyTemplateId === each.hevyTemplateId
        ? null
        : likedExercise(like, minutes, history)
    if (
      like !== undefined &&
      swapped !== null &&
      (swapped.weight === null || gymAccess)
    ) {
      used.add(like.hevyTemplateId)
      exercises.push(swapped)
      reasons.push(
        reason('exercise-liked', { title: like.title, from: each.exercise })
      )
      continue
    }
    if (!isAvoided(each.hevyTemplateId)) {
      exercises.push(each)
      continue
    }
    const listed = isStrengthKey(key) ? listedOf(key) : null
    const instead = (listed === null ? [] : closestExercises(listed)).find(
      (other) =>
        other !== key &&
        isStrengthKey(other) &&
        !isAvoided(EXERCISES[other].hevyTemplateId) &&
        (gymAccess || !EXERCISES[other].weighted) &&
        !holds(other)
    )
    const replacement =
      instead === undefined
        ? undefined
        : exercisesFor([prescriptionOf(instead, minutes)], history)[0]
    if (replacement !== undefined) exercises.push(replacement)
    reasons.push(
      reason('exercise-avoided', {
        exercise: each.exercise,
        instead: instead ?? '',
      })
    )
  }
  return { exercises, reasons }
}
