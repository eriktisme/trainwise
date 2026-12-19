import type { ExerciseEdit, PlannedExercise } from '@repo/contracts'
import {
  eachOf,
  editExercises,
  type EditedExercise,
  type ExerciseRange,
  mostThatFits,
  rangeOfExercise,
  type StrengthExercise,
  unchanged,
} from '@repo/strength'

import { exerciseNameOf, exerciseRows } from '@/plan/workout'

import { type ChangeFacts, changeExercises, keyOf, strengthOf } from './changes'

/** Sets and reps, or seconds of a hold, as the Athlete is setting them on the sheet. */
export interface SetsAndEach {
  readonly sets: number
  readonly each: number
}

const timesText = (exercise: StrengthExercise, { sets, each }: SetsAndEach) =>
  exercise.set.reps === null ? `${sets} × ${each}\u00a0s` : `${sets} × ${each}`

/** The Workout's exercises with the edits made, in the edits' order; empty when the edits no longer fit it. */
export const editedOf = (
  facts: ChangeFacts,
  edits: readonly ExerciseEdit[]
): readonly EditedExercise[] => {
  const edited = editExercises(
    facts.planned.map(strengthOf),
    facts.minutes,
    edits,
    facts.context
  )
  return 'refused' in edited ? [] : edited
}

/** What the exercise sheet shows for one exercise at sets and reps the Athlete is setting. */
export interface ExerciseSheet {
  readonly exercise: StrengthExercise
  readonly range: ExerciseRange
  /** As it stands before this sheet, such as 3 × 6. */
  readonly now: SetsAndEach
  readonly canFewerSets: boolean
  readonly canMoreSets: boolean
  readonly canFewerEach: boolean
  readonly canMoreEach: boolean
  /** "2 to 4", under Sets. */
  readonly setsRange: string
  /** "4 to 8 each set", or "20 to 60 s each set" for a hold, under Reps. */
  readonly eachRange: string
  /** "Session load 30", or "Session load 30 → 38" once it moves. */
  readonly load: string
  /** Said once the most or fewest is reached, such as "The most for the back squat: 4 sets of 8". */
  readonly limit: string | undefined
  /** "Changed from 3 × 6.", once a stepper moves. */
  readonly changedFrom: string | undefined
  /** Why it cannot be saved, with what fits, when it breaks the Week's load rule. */
  readonly overWeek: string | undefined
  /** The edits to save, with the Save button's words; undefined while there is nothing to save. */
  readonly save:
    | { readonly label: string; readonly edits: ExerciseEdit[] }
    | undefined
}

const lowerName = (exercise: StrengthExercise): string =>
  exercise.sizedFrom === undefined
    ? exercise.name.charAt(0).toLowerCase() + exercise.name.slice(1)
    : exercise.name

/** The sheet of the exercise at `at` in the edits' order, or undefined when there is none there or it has no range. */
export const exerciseSheet = (
  facts: ChangeFacts,
  edits: readonly ExerciseEdit[],
  at: number,
  draft: SetsAndEach | undefined
): ExerciseSheet | undefined => {
  const edited = editedOf(facts, edits)
  const one = edited[at]
  if (one === undefined) return undefined
  const range = rangeOfExercise(one.before)
  if (range === null) return undefined
  const { exercise, before } = one
  const now = { sets: exercise.sets, each: eachOf(exercise.set) }
  const asked = draft ?? now
  const moved = asked.sets !== now.sets || asked.each !== now.each
  const beforeEach = eachOf(before.set)
  const askedEdits = edits.map((edit, i) =>
    i === at
      ? {
          ...edit,
          sets: asked.sets === before.sets ? null : asked.sets,
          each: asked.each === beforeEach ? null : asked.each,
        }
      : edit
  )
  const outcome = moved ? changeExercises(facts, askedEdits) : undefined
  const after =
    outcome?.kind === 'changed' || outcome?.kind === 'over-week'
      ? outcome.trainingLoad
      : outcome?.kind === 'as-planned'
        ? facts.plannedLoad
        : facts.load
  const fits =
    outcome?.kind === 'over-week'
      ? mostThatFits(facts.week, facts.plannedLoad, edited, at, asked)
      : null
  const name = lowerName(exercise)
  const top = asked.sets === range.sets.high && asked.each === range.each.high
  const bottom = asked.sets === range.sets.low && asked.each === range.each.low
  const hold = exercise.set.reps === null
  return {
    exercise,
    range,
    now,
    canFewerSets: asked.sets > range.sets.low,
    canMoreSets: asked.sets < range.sets.high,
    canFewerEach: asked.each - range.step >= range.each.low,
    canMoreEach: asked.each + range.step <= range.each.high,
    setsRange: `${range.sets.low} to ${range.sets.high}`,
    eachRange: `${range.each.low} to ${range.each.high}${hold ? '\u00a0s' : ''} each set`,
    load:
      after === facts.load
        ? `Session load ${facts.load}`
        : `Session load ${facts.load} → ${after}`,
    limit: top
      ? `The most for the ${name}: ${asked.sets} sets of ${asked.each}${hold ? '\u00a0s' : ''}`
      : bottom
        ? `The fewest for the ${name}: ${asked.sets} sets of ${asked.each}${hold ? '\u00a0s' : ''}`
        : undefined,
    changedFrom: moved
      ? `Changed from ${timesText(exercise, now)}.`
      : undefined,
    overWeek:
      outcome?.kind === 'over-week'
        ? `${timesText(exercise, asked)} puts this Week’s load above what its plan allows. ${
            fits === null
              ? 'Nothing more than now fits.'
              : `Up to ${timesText(exercise, fits)} fits.`
          }`
        : undefined,
    save:
      outcome?.kind === 'changed' || outcome?.kind === 'as-planned'
        ? { label: `Save ${timesText(exercise, asked)}`, edits: askedEdits }
        : undefined,
  }
}

/** The edits with the exercise at `at` swapped for one from the Exercise List, its sets and reps as sized. */
export const swapped = (
  edits: readonly ExerciseEdit[],
  at: number,
  hevyTemplateId: string
): ExerciseEdit[] =>
  edits.map((edit, i) =>
    i === at ? { ...edit, to: hevyTemplateId, sets: null, each: null } : edit
  )

/** What changed on each exercise as the Workout shows it, such as "Swapped from back squat, 3 × 6 before, moved", or null for one as planned. */
export const changeNotes = (
  planned: readonly PlannedExercise[],
  edits: readonly ExerciseEdit[]
): (string | null)[] =>
  edits.map((edit, at) => {
    const home = planned.findIndex((each) => keyOf(each) === edit.from)
    const was = planned[home]
    if (was === undefined) return null
    const name = was.name ?? exerciseNameOf(was.exercise)
    const parts = [
      edit.to === null
        ? null
        : `swapped from ${was.name === undefined ? name.charAt(0).toLowerCase() + name.slice(1) : name}`,
      edit.sets === null && edit.each === null
        ? null
        : `${exerciseRows([was])[0]?.sets ?? ''} before`,
      home === at ? null : 'moved',
    ].filter((part) => part !== null)
    if (parts.length === 0) return null
    const said = parts.join(', ')
    return said.charAt(0).toUpperCase() + said.slice(1)
  })

/** The edits with everything changed on the exercise at `at` put back, its place in the planned order included. */
export const undoAt = (
  planned: readonly PlannedExercise[],
  edits: readonly ExerciseEdit[],
  at: number
): ExerciseEdit[] => {
  const edit = edits[at]
  if (edit === undefined) return [...edits]
  const home = planned.findIndex((each) => keyOf(each) === edit.from)
  const rest = edits.filter((_, i) => i !== at)
  rest.splice(Math.max(0, Math.min(home, rest.length)), 0, unchanged(edit.from))
  return rest
}

/** The items with the one at `from` moved to `to`. */
export const moved = <T>(
  items: readonly T[],
  from: number,
  to: number
): T[] => {
  const kept = [...items]
  const [item] = kept.splice(from, 1)
  if (item === undefined) return kept
  kept.splice(Math.max(0, Math.min(to, kept.length)), 0, item)
  return kept
}

/** Where a row dragged `dy` points from `from` lands: past each row whose middle it crossed. */
export const dropIndex = (
  heights: readonly number[],
  from: number,
  dy: number
): number => {
  let to = from
  let left = Math.abs(dy)
  const way = dy > 0 ? 1 : -1
  for (let at = from + way; at >= 0 && at < heights.length; at += way) {
    const height = heights[at] ?? 0
    if (left < height / 2) break
    left -= height
    to = at
  }
  return to
}

/** The places of the edits in the order the exercises were planned in. */
export const plannedOrder = (
  planned: readonly PlannedExercise[],
  edits: readonly ExerciseEdit[]
): number[] => {
  const home = (edit: ExerciseEdit) =>
    planned.findIndex((each) => keyOf(each) === edit.from)
  const order = edits.map((_, i) => i)
  order.sort((a, b) => home(edits[a]!) - home(edits[b]!))
  return order
}
