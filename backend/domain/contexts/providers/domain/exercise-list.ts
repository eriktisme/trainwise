/** One exercise of the Athlete's Exercise List, as Hevy's `GET /v1/exercise_templates` gives it for their account. */
export interface HevyExerciseTemplate {
  readonly id: string
  readonly title: string
  /** Hevy's exercise type, such as `weight_reps` or `duration`; kept as Hevy says it, since its list uses more than its spec names. */
  readonly type: string
  readonly primaryMuscleGroup: string
  readonly secondaryMuscleGroups: readonly string[]
  readonly equipment: string
  /** One the Athlete made themselves in Hevy. */
  readonly isCustom: boolean
}

/** What the Athlete, or the Coach for them, looks for in the Exercise List. */
export interface ExerciseSearch {
  /** Words of the name, in any order, spelt roughly. */
  readonly query: string
  /** One of Hevy's muscle groups, such as `quadriceps`, as the primary or a secondary one. */
  readonly muscleGroup?: string
  /** One of Hevy's equipment categories, such as `dumbbell`. */
  readonly equipment?: string
}

/** How old a copy of the Exercise List may grow before a search asks Hevy for it again. */
export const EXERCISE_LIST_FRESH_MS = 7 * 24 * 60 * 60 * 1000

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')

// Levenshtein distance, stopping once it passes `most`, so a long title costs little.
const withinEdits = (a: string, b: string, most: number): boolean => {
  if (Math.abs(a.length - b.length) > most) return false
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1)
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    if (Math.min(...current) > most) return false
    previous = current
  }
  return (previous[b.length] ?? most + 1) <= most
}

// One typo in a word of five letters or more, two in one of eight or more.
const typosAllowed = (word: string): number =>
  word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0

// How well one word of the search fits a title's words: whole, as the start of one, or within a typo or two.
const fitOf = (word: string, title: readonly string[]): number =>
  Math.max(
    0,
    ...title.map((each) =>
      each === word
        ? 3
        : each.startsWith(word) || (word.length >= 4 && word.startsWith(each))
          ? 2
          : withinEdits(word, each, typosAllowed(word))
            ? 1
            : 0
    )
  )

// The search written together runs over whole words of the title, such as `pushup` over Push Up, never inside a word.
const runsTogether = (together: string, title: readonly string[]): boolean =>
  title.some((_, from) => {
    let run = ''
    for (const word of title.slice(from)) {
      run += word
      if (run.startsWith(together)) return true
      if (!together.startsWith(run)) return false
    }
    return false
  })

/**
 * The exercises whose title holds every word of the search, in any order,
 * each whole, as the start of a word, or within a typo or two, and the
 * search written together, such as `pushup` for Push Up; best fits first,
 * then by title. Narrowed by muscle group and equipment when given.
 */
export const searchExerciseList = (
  list: readonly HevyExerciseTemplate[],
  search: ExerciseSearch,
  most: number
): HevyExerciseTemplate[] => {
  const words = wordsOf(search.query)
  const together = words.join('')
  return list
    .filter(
      (each) =>
        (search.muscleGroup === undefined ||
          each.primaryMuscleGroup === search.muscleGroup ||
          each.secondaryMuscleGroups.includes(search.muscleGroup)) &&
        (search.equipment === undefined || each.equipment === search.equipment)
    )
    .flatMap((each) => {
      const title = wordsOf(each.title)
      if (words.length === 0) return [{ each, fit: 0 }]
      if (runsTogether(together, title))
        return [{ each, fit: 3 * words.length }]
      const fits = words.map((word) => fitOf(word, title))
      return fits.every((fit) => fit > 0)
        ? [{ each, fit: fits.reduce((sum, fit) => sum + fit, 0) }]
        : []
    })
    .toSorted(
      (a, b) => b.fit - a.fit || a.each.title.localeCompare(b.each.title)
    )
    .slice(0, most)
    .map(({ each }) => each)
}
