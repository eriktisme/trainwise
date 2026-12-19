import {
  catalogueKeyOf,
  closestExercise,
  closestExercises,
  EXERCISES,
  type ExerciseSet,
  isStrength,
  type ListedExercise,
  listedKeyOf,
  takesWeight,
} from './catalogue'
import { type ExerciseRange, rangeOf, withinRange } from './ranges'
import { isStrengthKey, prescriptionOf } from './sessions'

/** One Exercise of a strength Workout, as phone and server both read it, without the weight, which only the server sets from the strength history. */
export interface StrengthExercise {
  /** Its catalogue key, such as `back-squat`, or `hevy:` and its Hevy ID for one from the Exercise List. */
  readonly exercise: string
  /** The catalogue's name, or the title in Hevy of one from the Exercise List. */
  readonly name: string
  readonly sets: number
  readonly set: ExerciseSet
  readonly eachSide: boolean
  readonly restSeconds: number
  /** Lifted with a weight, which takes a gym. */
  readonly weighted: boolean
  /** For one from the Exercise List, the catalogue Exercise its sets, reps and rest came from. */
  readonly sizedFrom?: string
}

/**
 * One planned Exercise as the Athlete changed it, by the key it was planned
 * under: swapped for another from their Exercise List, by its Hevy ID, and
 * with other sets or reps, or seconds for a hold; null keeps what was planned.
 */
export interface ExerciseEdit {
  readonly from: string
  readonly to: string | null
  readonly sets: number | null
  readonly each: number | null
}

export type ExerciseEditRefusal =
  | { readonly code: 'exercises-moved-on' }
  | { readonly code: 'not-in-list'; readonly exercise: string }
  | { readonly code: 'not-strength'; readonly exercise: string }
  | { readonly code: 'needs-gym'; readonly exercise: string }
  | { readonly code: 'already-in-workout'; readonly exercise: string }
  | { readonly code: 'out-of-range'; readonly exercise: string }

/** What can be read of the Athlete's Exercise List and Availability, the same on the phone and the server. */
export interface EditContext {
  readonly listed: (hevyTemplateId: string) => ListedExercise | undefined
  readonly gymAccess: boolean
}

/**
 * An exercise from the Exercise List sized for a Workout of these minutes:
 * a catalogue one as a template of those minutes prescribes it, any other
 * from its closest catalogue Exercise, never on each side, which Hevy's list
 * does not say. Null for one no strength session holds, such as cardio.
 */
export const sizedFor = (
  listed: ListedExercise,
  minutes: number
): StrengthExercise | null => {
  const itself = catalogueKeyOf(listed.hevyTemplateId)
  if (itself !== null && isStrengthKey(itself)) {
    const { sets, set, eachSide, restSeconds } = prescriptionOf(itself, minutes)
    return {
      exercise: itself,
      name: EXERCISES[itself].name,
      sets,
      set,
      eachSide,
      restSeconds,
      weighted: EXERCISES[itself].weighted,
    }
  }
  if (!isStrength(listed)) return null
  const from = closestExercise(listed)
  if (from === null || !isStrengthKey(from)) return null
  const { sets, set, restSeconds } = prescriptionOf(from, minutes)
  return {
    exercise: listedKeyOf(listed.hevyTemplateId),
    name: listed.title,
    sets,
    set,
    eachSide: false,
    restSeconds,
    weighted: takesWeight(listed),
    sizedFrom: from,
  }
}

/** An exercise of the Exercise List offered for a swap, with the sets, reps and rest it would get. */
export interface CloseMatch {
  readonly listed: ListedExercise
  readonly sized: StrengthExercise
}

// How far down an exercise's closest catalogue Exercises the one being swapped may sit for it to count as close.
const CLOSE = 3

/**
 * The exercises of the Exercise List closest to one in a Workout, to swap it
 * for: those a strength session can hold, with weights only with a gym, not
 * already in the Workout, and whose closest catalogue Exercises put the one
 * being swapped near the top, closest first, the list's order breaking a tie.
 */
export const closeMatches = (
  list: readonly ListedExercise[],
  swapping: Pick<StrengthExercise, 'exercise' | 'sizedFrom'>,
  minutes: number,
  {
    gymAccess,
    inWorkout,
  }: { readonly gymAccess: boolean; readonly inWorkout: readonly string[] },
  most: number
): CloseMatch[] => {
  const key = swapping.sizedFrom ?? swapping.exercise
  const ranked = list.flatMap((listed, order) => {
    const rank = closestExercises(listed).indexOf(key as never)
    if (rank === -1 || rank >= CLOSE) return []
    const sized = sizedFor(listed, minutes)
    if (
      sized === null ||
      (sized.weighted && !gymAccess) ||
      inWorkout.includes(sized.exercise)
    )
      return []
    return [{ listed, sized, rank, order }]
  })
  ranked.sort((a, b) => a.rank - b.rank || a.order - b.order)
  return ranked.slice(0, most).map(({ listed, sized }) => ({ listed, sized }))
}

/** The range an Exercise may be changed within: its own, or that of the catalogue Exercise it was sized from. */
export const rangeOfExercise = (
  exercise: Pick<StrengthExercise, 'exercise' | 'sizedFrom'>
): ExerciseRange | null => rangeOf(exercise.sizedFrom ?? exercise.exercise)

/** How much one set holds: its reps, or seconds of a hold. */
export const eachOf = (set: ExerciseSet): number => set.reps ?? set.seconds

const withEach = (set: ExerciseSet, each: number): ExerciseSet =>
  set.reps === null
    ? { reps: null, seconds: each }
    : { reps: each, seconds: null }

/** An Exercise as the Athlete changed it, and what it was before their sets and reps, which its share of the load is measured from. */
export interface EditedExercise {
  readonly exercise: StrengthExercise
  /** As planned, or as sized when swapped in, before any change to its sets or reps. */
  readonly before: StrengthExercise
  readonly edit: ExerciseEdit
}

/** No edit, so an Exercise as planned. */
export const unchanged = (from: string): ExerciseEdit => ({
  from,
  to: null,
  sets: null,
  each: null,
})

/** Whether the edits change nothing: every Exercise as planned, in the planned order. */
export const changesNothing = (
  planned: readonly StrengthExercise[],
  edits: readonly ExerciseEdit[]
): boolean =>
  edits.length === planned.length &&
  edits.every(
    (edit, i) =>
      edit.from === planned[i]?.exercise &&
      edit.to === null &&
      edit.sets === null &&
      edit.each === null
  )

/**
 * The Workout's Exercises with the Athlete's own changes, in their order, or
 * why not: the edits must name each planned Exercise once, a swap must be an
 * exercise of their Exercise List a strength session can hold, with weights
 * only with a gym, and not one the Workout already holds, and sets and reps
 * must stay inside the Exercise's range.
 */
export const editExercises = (
  planned: readonly StrengthExercise[],
  minutes: number,
  edits: readonly ExerciseEdit[],
  context: EditContext
): readonly EditedExercise[] | { readonly refused: ExerciseEditRefusal } => {
  const froms = edits.map(({ from }) => from)
  if (
    froms.length !== planned.length ||
    planned.some(({ exercise }) => !froms.includes(exercise)) ||
    new Set(froms).size !== froms.length
  )
    return { refused: { code: 'exercises-moved-on' } }
  const edited: EditedExercise[] = []
  for (const edit of edits) {
    const was = planned.find(({ exercise }) => exercise === edit.from)!
    let before = was
    if (edit.to !== null) {
      const listed = context.listed(edit.to)
      if (listed === undefined)
        return { refused: { code: 'not-in-list', exercise: edit.to } }
      const sized = sizedFor(listed, minutes)
      if (sized === null)
        return { refused: { code: 'not-strength', exercise: listed.title } }
      if (sized.weighted && !context.gymAccess)
        return { refused: { code: 'needs-gym', exercise: listed.title } }
      before = sized
    }
    const exercise =
      edit.sets === null && edit.each === null
        ? before
        : {
            ...before,
            sets: edit.sets ?? before.sets,
            set: withEach(before.set, edit.each ?? eachOf(before.set)),
          }
    if (exercise !== before) {
      const range = rangeOfExercise(before)
      if (
        range === null ||
        !withinRange(range, { sets: exercise.sets, each: eachOf(exercise.set) })
      )
        return { refused: { code: 'out-of-range', exercise: before.name } }
    }
    edited.push({ exercise, before, edit })
  }
  const keys = edited.map(({ exercise }) => exercise.exercise)
  const twice = edited.find(
    ({ exercise }, i) => keys.indexOf(exercise.exercise) !== i
  )
  if (twice !== undefined)
    return {
      refused: { code: 'already-in-workout', exercise: twice.exercise.name },
    }
  return edited
}

const volumeOf = ({ sets, set }: StrengthExercise): number => sets * eachOf(set)

/**
 * The Training Load of a strength Workout with its sets and reps changed:
 * each Exercise carries an equal share of the planned load, grown or shrunk
 * by how much more or less work its sets and reps now ask than before, so a
 * swap or a new order alone keeps the load.
 */
export const sessionLoad = (
  plannedLoad: number,
  edited: readonly Pick<EditedExercise, 'exercise' | 'before'>[]
): number =>
  edited.length === 0
    ? plannedLoad
    : Math.round(
        (plannedLoad *
          edited.reduce(
            (sum, { exercise, before }) =>
              sum + volumeOf(exercise) / volumeOf(before),
            0
          )) /
          edited.length
      )

/** What the load limit lets a Week hold, and what it holds now, the Workout being changed included. */
export interface WeekLoad {
  /** The most Training Load its Workouts may hold under the load limit; null when it is not known, as from an older server. */
  readonly limit: number | null
  readonly trainingLoad: number
}

/**
 * Whether a Workout's load may move from `before` to `after` in its Week: a
 * change that adds no load always may, even in a Week already over its limit,
 * such as one a kept day pushed there; any other must keep the Week within it.
 */
export const fitsWeek = (
  week: WeekLoad,
  before: number,
  after: number
): boolean =>
  after <= before ||
  week.limit === null ||
  week.trainingLoad - before + after <= week.limit

/**
 * The most of the asked sets and reps that keeps the Week within its limit:
 * the asked sets with fewer reps first, then fewer sets, each inside the
 * Exercise's range; null when nothing above what it holds now fits.
 */
export const mostThatFits = (
  week: WeekLoad,
  plannedLoad: number,
  edited: readonly EditedExercise[],
  at: number,
  asked: { readonly sets: number; readonly each: number }
): { readonly sets: number; readonly each: number } | null => {
  const changing = edited[at]
  if (changing === undefined) return null
  const range = rangeOfExercise(changing.before)
  if (range === null) return null
  const now = sessionLoad(plannedLoad, edited)
  const current = {
    sets: changing.exercise.sets,
    each: eachOf(changing.exercise.set),
  }
  const loadWith = (sets: number, each: number) =>
    sessionLoad(
      plannedLoad,
      edited.map((one, i) =>
        i === at
          ? {
              ...one,
              exercise: {
                ...one.exercise,
                sets,
                set: withEach(one.exercise.set, each),
              },
            }
          : one
      )
    )
  for (let sets = asked.sets; sets >= range.sets.low; sets -= 1)
    for (let each = asked.each; each >= range.each.low; each -= range.step) {
      if (sets === current.sets && each === current.each) return null
      if (sets * each <= current.sets * current.each) continue
      const after = loadWith(sets, each)
      if (fitsWeek(week, now, after)) return { sets, each }
    }
  return null
}

/** What a Workout's Exercises were when the Athlete changed them, by key, sets and reps, so a plan that plans them otherwise drops the change. */
export const baseOf = (
  exercises: readonly Pick<StrengthExercise, 'exercise' | 'sets' | 'set'>[]
): string =>
  exercises
    .map(({ exercise, sets, set }) => `${exercise}:${sets}x${eachOf(set)}`)
    .join(',')

/** The most exercises an Athlete can like: the places of a lower-body strength session, five, or of a full-body one, six. */
export const MOST_LIKES = { 'lower body': 5, 'full body': 6 } as const
