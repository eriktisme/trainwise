import type { ChangeWorkoutExercises, ListedExercise } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import { dayOf, endOfNextWeek } from '@/plan/days'
import { weeksOf } from '@/plan/week'
import type { PhoneDatabase } from '@/update/update'

import { changeExercises, type ChangeFacts, listedOf } from './changes'
import { withExerciseChanges } from './overlay'

export const EXERCISE_LIST_TABLES = [schema.exerciseList]

/** The Athlete's Exercise List as the last Update brought it, or undefined before the first. */
export const readExerciseList = (
  db: PhoneDatabase
): { readonly readAt: string; readonly exercises: ListedExercise[] } | undefined =>
  db.select().from(schema.exerciseList).get()

export const EXERCISE_CHANGE_TABLES = [
  schema.exerciseChanges,
  schema.seasonPlanVersions,
  schema.exerciseList,
  schema.availability,
]

/** The Athlete's own change to this Workout, with unsent ones on top, or undefined when it is as planned. */
export const readExerciseChange = (db: PhoneDatabase, workoutId: string) =>
  db
    .select()
    .from(schema.exerciseChanges)
    .where(eq(schema.exerciseChanges.workoutId, workoutId))
    .get()

/**
 * What changing this Workout's exercises is checked against: its planned
 * exercises and load, as the current Season Plan has them, and its Week's
 * load with the Athlete's other changes; undefined for one that is not a
 * strength Workout of the current plan.
 */
export const readChangeFacts = (
  db: PhoneDatabase,
  workoutId: string
): (ChangeFacts & { readonly date: string }) | undefined => {
  const version = db
    .select()
    .from(schema.seasonPlanVersions)
    .where(eq(schema.seasonPlanVersions.approved, true))
    .get()
  if (version === undefined) return undefined
  const changed = withExerciseChanges(
    version,
    db.select().from(schema.exerciseChanges).all()
  )
  const weeks = weeksOf(version.phases, version.exerciseLists)
  const at = weeks.findIndex(({ workouts }) =>
    workouts.some(({ id }) => id === workoutId)
  )
  const workout = weeks[at]?.workouts.find(({ id }) => id === workoutId)
  const now = weeksOf(changed.phases, changed.exerciseLists)[at]
  if (
    workout === undefined ||
    now === undefined ||
    workout.sport !== 'strength' ||
    workout.exercises.length === 0
  )
    return undefined
  const list = readExerciseList(db)?.exercises ?? []
  const gymAccess =
    db.select({ gymAccess: schema.availability.gymAccess })
      .from(schema.availability)
      .get()?.gymAccess ?? false
  return {
    date: workout.date,
    planned: workout.exercises,
    minutes: workout.minutes ?? 0,
    plannedLoad: workout.trainingLoad ?? 0,
    load:
      now.workouts.find(({ id }) => id === workoutId)?.trainingLoad ??
      workout.trainingLoad ??
      0,
    week: { limit: now.loadLimit ?? null, trainingLoad: now.trainingLoad },
    context: {
      listed: (id) => {
        const found = list.find((each) => each.id === id)
        return found === undefined ? undefined : listedOf(found)
      },
      gymAccess,
    },
  }
}

/**
 * Changes a strength Workout's exercises on the phone as TrainWise will:
 * within the window and the shared rules, or not at all, so a change it
 * would refuse never shows; every exercise as planned again removes it.
 */
export const applyChangeWorkoutExercises: Apply<'changeWorkoutExercises'> = (
  tx,
  { workoutId, exercises }: ChangeWorkoutExercises
) => {
  const facts = readChangeFacts(tx, workoutId)
  const today = dayOf(new Date())
  if (
    facts === undefined ||
    facts.date < today ||
    facts.date > endOfNextWeek(today)
  )
    return
  const outcome = changeExercises(facts, exercises)
  if (outcome.kind === 'as-planned') {
    tx.delete(schema.exerciseChanges)
      .where(eq(schema.exerciseChanges.workoutId, workoutId))
      .run()
    return
  }
  if (outcome.kind !== 'changed') return
  const row = {
    workoutId,
    base: outcome.base,
    edits: exercises,
    changed: outcome.changed,
    trainingLoad: outcome.trainingLoad,
    changedAt: new Date(),
  }
  tx.insert(schema.exerciseChanges)
    .values(row)
    .onConflictDoUpdate({ target: schema.exerciseChanges.workoutId, set: row })
    .run()
}
