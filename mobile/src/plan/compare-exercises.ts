import type { PlannedExercise, PlannedPhase } from '@repo/contracts'

import { formatDay, formatDayOfYear } from '@/format/format'
import { keyOf } from '@/strength/changes'

import { dateOf } from './days'
import { weeksOf } from './week'
import { exerciseRows, inSentence } from './workout'

/** A Version as far as comparing its Workouts needs. */
export interface ComparedPlan {
  readonly phases: readonly PlannedPhase[]
  readonly exerciseLists?: readonly (readonly PlannedExercise[])[]
}

/** Every Workout of a plan in order, each with its own exercises, since a place in `exerciseLists` means nothing in another Version. */
export const workoutsOf = (plan: ComparedPlan) =>
  weeksOf(plan.phases, plan.exerciseLists).flatMap((week) => week.workouts)

export type ListedWorkout = ReturnType<typeof workoutsOf>[number]

interface Shown {
  readonly key: string
  readonly name: string
  /** Its name mid-sentence; a title from Hevy stays as it is. */
  readonly inline: string
  /** "3 × 6". */
  readonly sets: string
}

/** One exercise that comes, goes, takes another's place or changes its sets: without `was` it comes, without `now` it goes. */
export interface ExerciseChange {
  readonly now: Shown | undefined
  readonly was: Shown | undefined
}

export interface ExerciseDiff {
  readonly changes: readonly ExerciseChange[]
  /** Whether the exercises both hold come in another order. */
  readonly reordered: boolean
}

const shownOf = (exercises: readonly PlannedExercise[]): Shown[] => {
  const rows = exerciseRows(exercises)
  const seen = new Map<string, number>()
  return exercises.map((each, at) => {
    const own = keyOf(each)
    const nth = seen.get(own) ?? 0
    seen.set(own, nth + 1)
    const name = rows[at]?.name ?? own
    return {
      key: `${own}:${nth}`,
      name,
      inline: each.name ?? inSentence(name),
      sets: rows[at]?.sets ?? '',
    }
  })
}

const SAME: ExerciseDiff = { changes: [], reordered: false }

/**
 * What one Workout's exercises become. One that comes takes the place of the
 * one that goes from the same spot between those both hold. A Workout without
 * exercises was drafted before they were kept, so it says nothing changed.
 */
export const compareExercises = (
  was: readonly PlannedExercise[],
  now: readonly PlannedExercise[]
): ExerciseDiff => {
  if (was.length === 0 || now.length === 0) return SAME
  const before = shownOf(was)
  const after = shownOf(now)
  const old = new Map(before.map((each) => [each.key, each]))
  const stays = new Set(after.map(({ key }) => key))
  const gone = new Map<number, Shown[]>()
  let spot = 0
  for (const each of before)
    if (stays.has(each.key)) spot += 1
    else gone.set(spot, [...(gone.get(spot) ?? []), each])
  spot = 0
  const changes: ExerciseChange[] = []
  for (const each of after) {
    const held = old.get(each.key)
    if (held === undefined)
      changes.push({ now: each, was: gone.get(spot)?.shift() })
    else {
      spot += 1
      if (held.sets !== each.sets) changes.push({ now: each, was: held })
    }
  }
  for (const left of gone.values())
    for (const each of left) changes.push({ now: undefined, was: each })
  const both = (list: readonly Shown[]) =>
    list
      .filter(({ key }) => old.has(key) && stays.has(key))
      .map(({ key }) => key)
      .join()
  return { changes, reordered: both(before) !== both(after) }
}

export const changesExercises = ({ changes, reordered }: ExerciseDiff) =>
  changes.length > 0 || reordered

/** The Workout of the current plan a Draft's Workout stands for: the same one, else the day's of its Sport. */
export const sameWorkoutIn = (
  workouts: readonly ListedWorkout[],
  { id, date, sport }: ListedWorkout
): ListedWorkout | undefined =>
  (id === undefined ? undefined : workouts.find((each) => each.id === id)) ??
  workouts.find((each) => each.date === date && each.sport === sport)

/** A change of exercises as it repeats through the Draft's Workouts. */
export interface RepeatedChange extends ExerciseChange {
  readonly key: string
  readonly sport: ListedWorkout['sport']
  /** The first day it is on, YYYY-MM-DD. */
  readonly from: string
  readonly workouts: number
  /** Whether its sets are not the same in every one of them. */
  readonly varies: boolean
}

export interface PlanExerciseChanges {
  readonly changes: readonly RepeatedChange[]
  /** The days of Workouts whose exercises the Athlete changed, which the Draft plans otherwise, so their change goes. */
  readonly ownDropped: readonly string[]
}

/**
 * How the exercises change from today on, each change once however many
 * Workouts it is in. `own` names the Workouts of the current plan that hold
 * the Athlete's own change, which are told apart as what the Draft drops.
 */
export const planExerciseChanges = (
  current: ComparedPlan,
  draft: ComparedPlan,
  today: string,
  own: ReadonlySet<string> = new Set()
): PlanExerciseChanges => {
  const old = workoutsOf(current)
  const found = new Map<string, RepeatedChange>()
  const ownDropped: string[] = []
  const shared: { readonly key: string; readonly date: string }[] = []
  for (const workout of workoutsOf(draft)) {
    if (workout.date < today || workout.exercises.length === 0) continue
    const before = sameWorkoutIn(old, workout)
    if (before === undefined) continue
    const diff = compareExercises(before.exercises, workout.exercises)
    if (!changesExercises(diff)) continue
    // Only an order that changes by itself is worth a line of its own.
    const changes: readonly ExerciseChange[] =
      diff.changes.length > 0
        ? diff.changes
        : [{ now: undefined, was: undefined }]
    const theirs = before.id !== undefined && own.has(before.id)
    if (theirs) ownDropped.push(workout.date)
    for (const change of changes) {
      const key = [workout.sport, change.was?.key, change.now?.key].join('|')
      if (theirs) {
        shared.push({ key, date: workout.date })
        continue
      }
      const known = found.get(key)
      found.set(
        key,
        known === undefined
          ? {
              ...change,
              key,
              sport: workout.sport,
              from: workout.date,
              workouts: 1,
              varies: false,
            }
          : {
              ...known,
              workouts: known.workouts + 1,
              varies:
                known.varies ||
                known.now?.sets !== change.now?.sets ||
                known.was?.sets !== change.was?.sets,
            }
      )
    }
  }
  // A swap the rest of the plan gets too counts on their day as well; one of their own only goes.
  for (const { key, date } of shared) {
    const known = found.get(key)
    if (known !== undefined)
      found.set(key, {
        ...known,
        from: date < known.from ? date : known.from,
        workouts: known.workouts + 1,
      })
  }
  return { changes: [...found.values()], ownDropped }
}

const MOST_NAMED = 3

const sessionsOf = (changes: readonly RepeatedChange[]) =>
  changes.every(({ sport }) => sport === 'strength')
    ? 'strength workouts'
    : changes.every(({ sport }) => sport === 'mobility')
      ? 'mobility workouts'
      : 'workouts'

// The same exercise can go for another in the shorter sessions, so each line says how many Workouts it is about.
const whereOf = (change: RepeatedChange, today: Date) => {
  const sessions = sessionsOf([change])
  return change.workouts === 1
    ? `your ${sessions.slice(0, -1)} on ${formatDay(dateOf(change.from), today)}`
    : `${change.workouts} ${sessions}, from ${formatDayOfYear(dateOf(change.from), today)}`
}

const lineOf = (change: RepeatedChange, today: Date): string => {
  const { now, was } = change
  const where = whereOf(change, today)
  if (now === undefined)
    return was === undefined
      ? `The exercises come in another order in ${where}.`
      : `Takes ${was.inline} out of ${where}.`
  if (was === undefined) return `Adds ${now.inline} to ${where}.`
  if (was.key !== now.key)
    return `${now.name} replaces ${was.inline} in ${where}.`
  return change.varies
    ? `${now.name} changes its sets or reps in ${where}.`
    : `${now.name} is ${now.sets}, was ${was.sets}, in ${where}.`
}

/** The exercises that change, in a line each on the Draft's card, or how many once there are too many to name. */
export const exerciseChangeLines = (
  changes: readonly RepeatedChange[],
  today: string
): string[] => {
  const now = dateOf(today)
  if (changes.length <= MOST_NAMED)
    return changes.map((change) => lineOf(change, now))
  const from = changes.reduce(
    (first, each) => (each.from < first ? each.from : first),
    changes[0]?.from ?? today
  )
  return [
    `${changes.length} exercises change in your ${sessionsOf(changes)}, from ${formatDayOfYear(dateOf(from), now)}.`,
  ]
}

/** What the Athlete changed themselves that the Draft plans otherwise, so accepting it never takes that away unseen. */
export const ownDroppedLine = (
  days: readonly string[],
  today: string
): string | undefined => {
  const names = days.map((day) => formatDay(dateOf(day), dateOf(today)))
  const last = names.at(-1)
  if (last === undefined) return undefined
  return names.length === 1
    ? `Drops the exercise changes you made on ${last}.`
    : `Drops the exercise changes you made on ${names.slice(0, -1).join(', ')} and ${last}.`
}

/** One change of exercises as a row of the review. */
export interface ExerciseChangeRow {
  readonly key: string
  readonly name: string
  readonly tag: string
  /** "3 × 6", or empty when they differ between Workouts. */
  readonly sets: string
  /** "was Romanian deadlift · 3 × 6", or empty for one that comes or goes. */
  readonly was: string
}

/** A change of exercises in its parts, for the review's list and for the day it is on. */
export const exerciseChangeRow = (
  { now, was }: ExerciseChange,
  varies = false
): ExerciseChangeRow => {
  const key = `${was?.key ?? ''}|${now?.key ?? ''}`
  const row = { key, tag: '', sets: '', was: '' }
  const shown = now ?? was
  if (shown === undefined) return { ...row, name: 'Another order' }
  const sets = varies ? '' : shown.sets
  if (now === undefined)
    return { ...row, name: shown.name, tag: 'Dropped', sets }
  if (was === undefined) return { ...row, name: now.name, tag: 'New', sets }
  if (was.key === now.key)
    return varies
      ? { ...row, name: now.name, tag: 'Other sets or reps' }
      : { ...row, name: now.name, sets, was: `was ${was.sets}` }
  return {
    ...row,
    name: now.name,
    sets,
    was: varies ? `was ${was.inline}` : `was ${was.inline} · ${was.sets}`,
  }
}

/** "From 24 December · 12 workouts", or "Thu 24 Dec" for one. */
export const repeatedWhen = (
  { from, workouts }: RepeatedChange,
  today: string
): string =>
  workouts === 1
    ? formatDay(dateOf(from), dateOf(today))
    : `From ${formatDayOfYear(dateOf(from), dateOf(today))} · ${workouts} workouts`
