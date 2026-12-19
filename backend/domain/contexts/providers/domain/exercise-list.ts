export {
  type ExerciseSearch,
  type HevyExerciseTemplate,
  searchExerciseList,
} from '@repo/strength'

/** How old a copy of the Exercise List may grow before a search asks Hevy for it again. */
export const EXERCISE_LIST_FRESH_MS = 7 * 24 * 60 * 60 * 1000
