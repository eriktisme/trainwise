import { isStrength, MOST_LIKES } from '@repo/strength'

import type { ListedExercise } from '@/domain/engine'

import type { ExerciseMark, ExerciseMarkKind } from '../domain/exercise-marks'

/** The Athlete's exercise marks, bound to them when made. */
export interface AthletesExerciseMarks {
  readonly list: () => Promise<ExerciseMark[]>
  readonly save: (mark: ExerciseMark) => Promise<void>
  readonly remove: (hevyTemplateId: string) => Promise<void>
}

export interface ExerciseMarkPorts {
  readonly marks: AthletesExerciseMarks
  readonly listed: (
    hevyTemplateId: string
  ) => Promise<ListedExercise | undefined>
  readonly hevyConnected: () => Promise<boolean>
  readonly strengthFocus: () => Promise<keyof typeof MOST_LIKES>
}

export type ExerciseMarkAnswer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: string
      readonly message: string
    }

const refused = (reason: string, message: string): ExerciseMarkAnswer => ({
  status: 'refused',
  reason,
  message,
})

/**
 * Likes or avoids an exercise of the Athlete's Exercise List, or clears its
 * mark: one of the two, so a like replaces an avoid. Only with Hevy, for one
 * a strength session can hold, and no more likes than a session has places.
 * It drafts nothing itself: the API announces each mark, so one Draft follows
 * once the marks settle.
 */
export const markExercise = async (
  ports: ExerciseMarkPorts,
  {
    hevyTemplateId,
    mark,
  }: {
    readonly hevyTemplateId: string
    readonly mark: ExerciseMarkKind | null
  },
  markedAt: Date
): Promise<ExerciseMarkAnswer> => {
  if (mark === null) {
    await ports.marks.remove(hevyTemplateId)
    return { status: 'accepted' }
  }
  if (!(await ports.hevyConnected()))
    return refused(
      'hevy not connected',
      'Liking and avoiding exercises needs Hevy connected, so your mark was undone.'
    )
  const listed = await ports.listed(hevyTemplateId)
  if (listed === undefined)
    return refused(
      'exercise not in list',
      'That exercise is no longer in your Hevy list, so your mark was undone.'
    )
  if (!isStrength(listed))
    return refused(
      'not a strength exercise',
      `${listed.title} is cardio or counted in distance, so a strength session never holds it.`
    )
  const marks = await ports.marks.list()
  const most = MOST_LIKES[await ports.strengthFocus()]
  if (
    mark === 'like' &&
    marks.filter(
      (each) => each.mark === 'like' && each.hevyTemplateId !== hevyTemplateId
    ).length >= most
  )
    return refused(
      'too many likes',
      `A strength session has places for ${most} exercises, so you can like ${most} at most.`
    )
  await ports.marks.save({ ...listed, mark, markedAt, inUse: true })
  return { status: 'accepted' }
}
