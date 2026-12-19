import type { ExercisePreferences, ListedExercise } from '@/domain/engine'

/** Whether the Athlete likes or avoids an exercise, one or the other. */
export type ExerciseMarkKind = 'like' | 'avoid'

/** An exercise of the Athlete's Exercise List they like or avoid, as the List had it when they marked it. */
export interface ExerciseMark extends ListedExercise {
  readonly mark: ExerciseMarkKind
  readonly markedAt: Date
  /** False while Hevy is disconnected, so it is kept but plans nothing. */
  readonly inUse: boolean
}

/** What the Training Engine honours of the marks, oldest first, or undefined with none in use. */
export const preferencesOf = (
  marks: readonly ExerciseMark[]
): ExercisePreferences | undefined => {
  const used = marks.filter(({ inUse }) => inUse)
  used.sort((a, b) => a.markedAt.getTime() - b.markedAt.getTime())
  if (used.length === 0) return undefined
  const listed = ({
    hevyTemplateId,
    title,
    type,
    primaryMuscleGroup,
    equipment,
  }: ExerciseMark): ListedExercise => ({
    hevyTemplateId,
    title,
    type,
    primaryMuscleGroup,
    equipment,
  })
  return {
    liked: used.filter(({ mark }) => mark === 'like').map(listed),
    avoided: used.filter(({ mark }) => mark === 'avoid').map(listed),
  }
}
