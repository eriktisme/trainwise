import type {
  ExerciseMarkKind,
  ListedExercise,
  MarkExercise,
} from '@repo/contracts'
import {
  EXERCISES,
  type ExerciseKey,
  isStrength,
  MOST_LIKES,
} from '@repo/strength'
import { and, eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

import { readExerciseList } from './rows'

export const EXERCISE_MARK_TABLES = [
  schema.exerciseMarks,
  schema.exerciseList,
  schema.chosenSports,
  schema.outbox,
]

/** What liking and avoiding exercises reads: the marks, the Exercise List, the Strength Focus and each mark TrainWise refused. */
export const readMarkState = (db: PhoneDatabase) => ({
  marks: db.select().from(schema.exerciseMarks).all(),
  list: readExerciseList(db),
  focus:
    db
      .select({ focus: schema.chosenSports.strengthFocus })
      .from(schema.chosenSports)
      .get()?.focus ?? 'lower body',
  refused: db
    .select({ id: schema.outbox.id, message: schema.outbox.message })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'markExercise'),
        eq(schema.outbox.status, 'refused')
      )
    )
    .all(),
})

export type MarkState = ReturnType<typeof readMarkState>

/** The Athlete's mark on an exercise of the Exercise List, if any. */
export const markOf = (
  { marks }: Pick<MarkState, 'marks'>,
  hevyTemplateId: string
): ExerciseMarkKind | undefined =>
  marks.find((each) => each.hevyTemplateId === hevyTemplateId)?.mark

/** The Athlete's marks by Hevy ID. */
export const marksById = ({
  marks,
}: Pick<MarkState, 'marks'>): ReadonlyMap<string, ExerciseMarkKind> =>
  new Map(marks.map(({ hevyTemplateId, mark }) => [hevyTemplateId, mark]))

/** The Hevy ID an exercise goes by, from its key in a change, such as `hevy:` and its ID or a catalogue Exercise, or undefined for one Hevy has none for. */
export const hevyIdOfKey = (key: string): string | undefined =>
  key.startsWith('hevy:')
    ? key.slice('hevy:'.length)
    : key in EXERCISES
      ? (EXERCISES[key as ExerciseKey].hevyTemplateId ?? undefined)
      : undefined

/** Why TrainWise would refuse this mark, as it says it, or undefined when it keeps it. */
export const markRefusal = (
  { marks, list, focus }: MarkState,
  { hevyTemplateId, mark }: MarkExercise
): string | undefined => {
  if (mark === null) return undefined
  const listed = list?.exercises.find(({ id }) => id === hevyTemplateId)
  if (listed === undefined)
    return 'That exercise is no longer in your Hevy list.'
  if (!isStrength(listed))
    return `${listed.title} is cardio or counted in distance, so a strength session never holds it.`
  const most = MOST_LIKES[focus]
  if (
    mark === 'like' &&
    marks.filter(
      (each) => each.mark === 'like' && each.hevyTemplateId !== hevyTemplateId
    ).length >= most
  )
    return `A strength session has places for ${most} exercises, so you can like ${most} at most.`
  return undefined
}

/** Likes or avoids an exercise, or clears its mark, on the phone as TrainWise will, so a mark it would refuse never shows. */
export const applyMarkExercise: Apply<'markExercise'> = (tx, payload) => {
  const state = readMarkState(tx)
  if (markRefusal(state, payload) !== undefined) return
  const { hevyTemplateId, mark } = payload
  if (mark === null) {
    tx.delete(schema.exerciseMarks)
      .where(eq(schema.exerciseMarks.hevyTemplateId, hevyTemplateId))
      .run()
    return
  }
  const listed = state.list?.exercises.find(({ id }) => id === hevyTemplateId)
  if (listed === undefined) return
  const row = {
    hevyTemplateId,
    mark,
    title: listed.title,
    primaryMuscleGroup: listed.primaryMuscleGroup,
    equipment: listed.equipment,
    markedAt: new Date(),
  }
  tx.insert(schema.exerciseMarks)
    .values(row)
    .onConflictDoUpdate({
      target: schema.exerciseMarks.hevyTemplateId,
      set: row,
    })
    .run()
}

/**
 * Each muscle group whose every strength exercise in the Exercise List the
 * Athlete avoids, as a person writes it, so they learn its sessions go
 * without it.
 */
export const allAvoided = ({ marks, list }: MarkState): string[] => {
  const avoided = new Set(
    marks.filter(({ mark }) => mark === 'avoid').map((m) => m.hevyTemplateId)
  )
  const groups = new Map<string, ListedExercise[]>()
  for (const each of list?.exercises ?? [])
    if (isStrength(each))
      groups.set(each.primaryMuscleGroup, [
        ...(groups.get(each.primaryMuscleGroup) ?? []),
        each,
      ])
  const found = [...groups]
    .filter(([, all]) => all.every(({ id }) => avoided.has(id)))
    .map(([group]) => group.replaceAll('_', ' '))
  found.sort()
  return found
}
