import type {
  ApplyWorkoutOption,
  PlannedPhase,
  PlannedReason,
  PlannedWorkout,
  WorkoutOption,
} from '@repo/contracts'
import { and, eq, inArray } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

import { addDays } from './days'
import type { MoveFacts } from './move'

/** A Version as a change by hand rewrites it: its Phases, and the reasons its Workouts name by place. */
export interface HandPlan {
  readonly phases: readonly PlannedPhase[]
  readonly reasons: readonly PlannedReason[]
}

const PENDING = ['waiting', 'accepted'] as const

// A move or share named as the other, after the day it lands on changed, is the same change, as TrainWise reads it.
const sameKind = (a: string, b: string) =>
  a === b ||
  ((a === 'move' || a === 'share') && (b === 'move' || b === 'share'))

/** The stored option a change names, or undefined once an Update no longer brings it. */
export const optionOf = (
  options: readonly WorkoutOption[],
  change: Pick<ApplyWorkoutOption, 'kind' | 'date' | 'swapWith'>
): WorkoutOption | undefined =>
  options.find(
    (option) =>
      sameKind(option.kind, change.kind) &&
      option.date === change.date &&
      option.swapWith === change.swapWith
  )

const inWeek = (startsOn: string, date: string) =>
  date >= startsOn && date <= addDays(startsOn, 6)

// What a Workout adds to its Week, as TrainWise counts it: a Goal Event nothing, mobility only its minutes.
const sizeOf = (workout: PlannedWorkout) => ({
  load:
    workout.kind === 'goal-event' || workout.kind === 'mobility'
      ? 0
      : (workout.trainingLoad ?? 0),
  minutes: workout.kind === 'goal-event' ? 0 : (workout.minutes ?? 0),
})

// Where a Workout came from, which a later change of its day replaces, as the engine keeps only the newest.
const DAY_CODES = new Set(['moved', 'swapped', 'swapped-for-readiness'])

const total = (list: readonly PlannedWorkout[], of: 'load' | 'minutes') =>
  list.reduce((sum, each) => sum + sizeOf(each)[of], 0)

// Each arriving Workout after those already on its day, as Hermes has no toSorted.
const placed = (
  kept: readonly PlannedWorkout[],
  arriving: readonly PlannedWorkout[]
): PlannedWorkout[] => {
  const list = [...kept]
  for (const each of arriving) {
    const at = list.findIndex(({ date }) => date > each.date)
    list.splice(at === -1 ? list.length : at, 0, each)
  }
  return list
}

/** Each Workout replaced by what it becomes, put in the Week its day falls in, with both Weeks' totals moved. */
const withWorkouts = (
  phases: readonly PlannedPhase[],
  changed: ReadonlyMap<string, PlannedWorkout>
): PlannedPhase[] =>
  phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => {
      const lost = week.workouts.filter(
        ({ id }) => id !== undefined && changed.has(id)
      )
      const gained = [...changed.values()].filter(({ date }) =>
        inWeek(week.startsOn, date)
      )
      if (lost.length === 0 && gained.length === 0) return week
      return {
        ...week,
        trainingLoad: Math.max(
          0,
          week.trainingLoad + total(gained, 'load') - total(lost, 'load')
        ),
        minutes: Math.max(
          0,
          week.minutes + total(gained, 'minutes') - total(lost, 'minutes')
        ),
        workouts: placed(
          week.workouts.filter(
            ({ id }) => id === undefined || !changed.has(id)
          ),
          gained
        ),
      }
    }),
  }))

/**
 * The Version as the change makes it, shown on the phone until the Update
 * that brings what TrainWise made of it: a move, share or swap changes days,
 * and a shorten or ease takes what the option says the Workout becomes,
 * without its steps, which that Update brings. Undefined when the plan no
 * longer holds a Workout it names, or a shorten or ease has no option to
 * say what it becomes.
 */
export const handChanged = (
  plan: HandPlan,
  change: Pick<ApplyWorkoutOption, 'workoutId' | 'kind' | 'date' | 'swapWith'>,
  option: WorkoutOption | undefined
): { phases: PlannedPhase[]; reasons: PlannedReason[] } | undefined => {
  const workouts = plan.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  const workout = workouts.find(({ id }) => id === change.workoutId)
  if (workout === undefined) return undefined
  const reasons = [...plan.reasons]
  const because = (
    each: PlannedWorkout,
    code: string,
    params: PlannedReason['params']
  ): number[] => {
    reasons.push({ code, params })
    const kept = (each.reasons ?? []).filter(
      (at) =>
        !DAY_CODES.has(plan.reasons[at]?.code ?? '') ||
        (code !== 'moved' && code !== 'swapped')
    )
    return [...kept, reasons.length - 1]
  }
  const changed = new Map<string, PlannedWorkout>()
  const id = change.workoutId
  if (change.kind === 'move' || change.kind === 'share') {
    changed.set(id, {
      ...workout,
      date: change.date,
      reasons: because(workout, 'moved', { from: workout.date }),
    })
  } else if (change.kind === 'swap') {
    const other = workouts.find(({ id: each }) => each === change.swapWith)
    if (other?.id === undefined) return undefined
    changed.set(id, {
      ...workout,
      date: other.date,
      reasons: because(workout, 'swapped', { from: workout.date }),
    })
    changed.set(other.id, {
      ...other,
      date: workout.date,
      reasons: because(other, 'swapped', { from: other.date }),
    })
  } else {
    if (option === undefined) return undefined
    const { steps: _steps, fuelling: _fuelling, ...rest } = workout
    changed.set(id, {
      ...rest,
      ...option.becomes,
      minutes: option.minutes,
      trainingLoad: option.trainingLoad,
      reasons:
        change.kind === 'shorten'
          ? because(workout, 'shortened', { from: workout.minutes ?? 0 })
          : because(workout, 'eased', { from: workout.template ?? '' }),
    })
  }
  return { phases: withWorkouts(plan.phases, changed), reasons }
}

/** The changes by hand not yet confirmed by an Update, oldest first, each but those an Undo after it takes back. */
export const pendingHandChanges = (
  tx: PhoneDatabase
): (ApplyWorkoutOption & { readonly status: 'waiting' | 'accepted' })[] => {
  const rows = tx
    .select({
      name: schema.outbox.name,
      payload: schema.outbox.payload,
      status: schema.outbox.status,
    })
    .from(schema.outbox)
    .where(
      and(
        inArray(schema.outbox.name, [
          'applyWorkoutOption',
          'undoWorkoutChange',
        ]),
        inArray(schema.outbox.status, [...PENDING])
      )
    )
    .orderBy(schema.outbox.position)
    .all()
  const undone = new Set(
    rows.flatMap(({ name, payload }) =>
      name === 'undoWorkoutChange'
        ? [(payload as { readonly changeId: string }).changeId]
        : []
    )
  )
  return rows.flatMap(({ name, payload, status }) => {
    const change = payload as ApplyWorkoutOption
    return name === 'applyWorkoutOption' &&
      !undone.has(change.changeId) &&
      status !== 'refused'
      ? [{ ...change, status }]
      : []
  })
}

/**
 * Shows a change by hand at once: the current Version as it makes it, from
 * the option the last Update brought. One an Undo after it takes back
 * changes nothing, so a rebuild never shows it while the Undo waits.
 */
export const applyHandChange: Apply<'applyWorkoutOption'> = (tx, change) => {
  const undone = tx
    .select({ payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'undoWorkoutChange'),
        inArray(schema.outbox.status, [...PENDING])
      )
    )
    .all()
    .some(
      ({ payload }) =>
        (payload as { readonly changeId: string }).changeId === change.changeId
    )
  if (undone) return
  const row = tx
    .select()
    .from(schema.seasonPlanVersions)
    .where(eq(schema.seasonPlanVersions.approved, true))
    .get()
  if (row === undefined) return
  const stored = tx
    .select()
    .from(schema.workoutOptions)
    .where(eq(schema.workoutOptions.workoutId, change.workoutId))
    .get()
  const made = handChanged(
    { phases: row.phases, reasons: row.reasons ?? [] },
    change,
    optionOf(stored?.options ?? [], change)
  )
  if (made === undefined) return
  tx.update(schema.seasonPlanVersions)
    .set({ phases: made.phases, reasons: made.reasons })
    .where(eq(schema.seasonPlanVersions.id, row.id))
    .run()
}

/** An Undo changes nothing of its own: the change it names stops showing, as `applyHandChange` reads it. */
export const applyUndoHandChange: Apply<'undoWorkoutChange'> = () => {}

/**
 * The Workouts a change by hand not yet confirmed could make unsafe to move
 * again, until an Update checks the Week anew: each Workout of a Week it
 * changed, whose load moved, and each on the day before or after a day it
 * changed. Days are read from the plan as TrainWise confirmed it.
 */
export const lockedByChanges = (
  confirmed: readonly PlannedPhase[],
  changes: readonly Pick<
    ApplyWorkoutOption,
    'workoutId' | 'date' | 'swapWith'
  >[],
  shown: readonly PlannedPhase[]
): ReadonlySet<string> => {
  const dayOf = new Map(
    confirmed.flatMap((phase) =>
      phase.weeks.flatMap((week) =>
        week.workouts.flatMap(({ id, date }) =>
          id === undefined ? [] : [[id, date] as const]
        )
      )
    )
  )
  const days = new Set(
    changes.flatMap(({ workoutId, date, swapWith }) => [
      date,
      ...[workoutId, swapWith].flatMap((id) => {
        const was = id === null ? undefined : dayOf.get(id)
        return was === undefined ? [] : [was]
      }),
    ])
  )
  const near = new Set(
    [...days].flatMap((day) => [addDays(day, -1), day, addDays(day, 1)])
  )
  const weeks = shown.flatMap((phase) =>
    phase.weeks.filter((week) =>
      [...days].some((day) => inWeek(week.startsOn, day))
    )
  )
  return new Set(
    shown.flatMap((phase) =>
      phase.weeks.flatMap((week) =>
        week.workouts.flatMap(({ id, date }) =>
          id !== undefined && (weeks.includes(week) || near.has(date))
            ? [id]
            : []
        )
      )
    )
  )
}

const approvedOf = (
  tx: PhoneDatabase,
  table:
    | typeof schema.seasonPlanVersions
    | typeof schema.confirmedSeasonPlanVersions
) => tx.select().from(table).where(eq(table.approved, true)).get()

// The day a confirmed change took a Workout from, as its newest moved or swapped reason says.
const movedFrom = (
  workout: PlannedWorkout,
  reasons: readonly PlannedReason[]
): string | undefined => {
  const from = (workout.reasons ?? [])
    .map((at) => reasons[at])
    .findLast(
      (reason) => reason?.code === 'moved' || reason?.code === 'swapped'
    )?.params.from
  return typeof from === 'string' ? from : undefined
}

/** The tables `readMoveFacts` reads, for a screen to follow. */
export const MOVE_TABLES = [
  schema.seasonPlanVersions,
  schema.confirmedSeasonPlanVersions,
  schema.workoutOptions,
  schema.outbox,
]

/** Everything a screen reads to move any Workout of the current plan. */
export interface MoveState {
  readonly shown: PlanRowLike | undefined
  readonly confirmed: PlanRowLike | undefined
  readonly options: readonly {
    readonly workoutId: string
    readonly options: readonly WorkoutOption[]
    readonly checkedAt: Date
  }[]
  readonly pending: ReturnType<typeof pendingHandChanges>
}

interface PlanRowLike {
  readonly phases: readonly PlannedPhase[]
  readonly reasons: readonly PlannedReason[] | null
}

export const readMoveState = (tx: PhoneDatabase): MoveState => ({
  shown: approvedOf(tx, schema.seasonPlanVersions),
  confirmed: approvedOf(tx, schema.confirmedSeasonPlanVersions),
  options: tx.select().from(schema.workoutOptions).all(),
  pending: pendingHandChanges(tx),
})

/**
 * What the phone knows about moving one Workout of the current Season Plan,
 * without signal: its checked days, whether a change not yet confirmed
 * locks it, and the day a change took it from. Undefined when the current
 * plan has no Workout with this ID.
 */
export const moveFactsOf = (
  { shown, confirmed, options, pending }: MoveState,
  workoutId: string,
  today: string,
  done: ReadonlySet<string>
): MoveFacts | undefined => {
  if (shown === undefined) return undefined
  const week = shown.phases
    .flatMap((phase) => phase.weeks)
    .find((each) => each.workouts.some(({ id }) => id === workoutId))
  const workout = week?.workouts.find(({ id }) => id === workoutId)
  if (week === undefined || workout?.id === undefined) return undefined
  const locked = lockedByChanges(confirmed?.phases ?? [], pending, shown.phases)
  const own = pending.findLast(
    (change) => change.workoutId === workoutId || change.swapWith === workoutId
  )
  const confirmedDay = (id: string) =>
    confirmed?.phases
      .flatMap((phase) => phase.weeks.flatMap((each) => each.workouts))
      .find((each) => each.id === id)?.date
  const pendingFrom = own === undefined ? undefined : confirmedDay(workoutId)
  const from = pendingFrom ?? movedFrom(workout, shown.reasons ?? [])
  return {
    workout: { ...workout, id: workout.id },
    phases: shown.phases,
    today,
    doneToday: shown.phases.some((phase) =>
      phase.weeks.some((each) =>
        each.workouts.some(
          ({ id, date }) => date === today && id !== undefined && done.has(id)
        )
      )
    ),
    done: done.has(workoutId),
    stored: options.find((each) => each.workoutId === workoutId),
    locked: locked.has(workoutId),
    back:
      from === undefined || from < today || from === workout.date
        ? undefined
        : {
            day: from,
            undo:
              own !== undefined && pendingFrom !== undefined
                ? own.changeId
                : null,
          },
    pending: own !== undefined,
    week: { trainingLoad: week.trainingLoad, minutes: week.minutes },
  }
}

export const readMoveFacts = (
  tx: PhoneDatabase,
  workoutId: string,
  today: string,
  done: ReadonlySet<string>
): MoveFacts | undefined =>
  moveFactsOf(readMoveState(tx), workoutId, today, done)

/** The outbox row of a change by hand still waiting for signal, or undefined once it was sent. */
export const waitingChangeRow = (
  tx: PhoneDatabase,
  changeId: string
): string | undefined =>
  tx
    .select({ id: schema.outbox.id, payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'applyWorkoutOption'),
        eq(schema.outbox.status, 'waiting')
      )
    )
    .all()
    .find(
      ({ payload }) => (payload as ApplyWorkoutOption).changeId === changeId
    )?.id
