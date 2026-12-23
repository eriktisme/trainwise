import type { PlannedPhase, PlannedWorkout } from '@repo/contracts'

import { formatDay, formatDays, formatHours } from '@/format/format'

import {
  averageHours,
  changedDays,
  named,
  pairPhases,
  sameDay,
  sameWorkouts,
} from './changes'
import {
  changesExercises,
  type ComparedPlan,
  compareExercises,
  exerciseChangeRow,
  type ExerciseChangeRow,
  type ListedWorkout,
  ownDroppedLine,
  planExerciseChanges,
  repeatedWhen,
  sameWorkoutIn,
  workoutsOf,
} from './compare-exercises'
import { addDays, dateOf, daysBetween } from './days'
import { minutesOf, type WeekMinutes, weekHours } from './phase-detail'
import type { GoalEventFacts } from './season'
import { workoutDetail, workoutTitle } from './workout'

type Plan = ComparedPlan

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

const spanOf = (phase: PlannedPhase, today: Date) =>
  formatDays(dateOf(phase.startsOn), dateOf(phase.endsOn), today)

/** One Phase on a lane of the season, placed by its days as a share of the whole. */
export interface LanePhase {
  readonly key: string
  readonly name: string
  /** Where it starts and how much of the lane it takes, in percent. */
  readonly left: number
  readonly width: number
  /** Whether the Draft moves it, adds it or drops it. */
  readonly changed: boolean
}

export interface MovedPhase {
  /** Its place in the Draft, which its screen opens by; undefined for a Phase the Draft drops. */
  readonly index: number | undefined
  readonly name: string
  /** "1 week longer", "New" or "Dropped". */
  readonly tag: string
  /** "1 December to 1 February · 9 weeks". */
  readonly now: string
  /** "was 1 December to 25 January · 8 weeks", or empty for a new Phase. */
  readonly was: string
}

export interface DraftReview {
  readonly lanes: {
    readonly now: readonly LanePhase[]
    readonly draft: readonly LanePhase[]
  }
  /** The first and last month the lanes cover, for their ends. */
  readonly ends: { readonly from: string; readonly to: string }
  readonly moved: readonly MovedPhase[]
  /** The Draft's Phases it leaves where they were, and how many of their days change. */
  readonly same: readonly { readonly name: string; readonly days: string }[]
  /** Each change of exercises once, however many Workouts it is in. */
  readonly exercises: readonly (ExerciseChangeRow & { readonly when: string })[]
  /** The Athlete's own exercise changes it drops, in words, or undefined. */
  readonly ownDropped: string | undefined
  /** How many days from today on the Draft changes. */
  readonly days: number
  /** "7 h", a typical Week ahead in the Draft, and what it is now, when they differ. */
  readonly hours: { readonly now: string; readonly was: string } | undefined
}

const dayCount = (days: number) =>
  days === 0 ? 'Same' : plural(days, 'day changes', 'days change')

const weeksText = (phase: PlannedPhase) =>
  plural(phase.weeks.length, 'week', 'weeks')

// What changed about a Phase it kept, in a few words: its length first, else where it moved.
const tagOf = (now: PlannedPhase, was: PlannedPhase): string => {
  const longer = now.weeks.length - was.weeks.length
  if (longer > 0) return `${plural(longer, 'week', 'weeks')} longer`
  if (longer < 0) return `${plural(-longer, 'week', 'weeks')} shorter`
  const later = Math.round(daysBetween(was.startsOn, now.startsOn) / 7)
  if (later > 0) return `${plural(later, 'week', 'weeks')} later`
  if (later < 0) return `${plural(-later, 'week', 'weeks')} earlier`
  return 'Moved'
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/**
 * What a Draft does to the season, for its review: both versions as lanes
 * over the same days, the Phases it moves, adds or drops, and how many days
 * and hours change.
 */
export const draftReview = (
  current: Plan,
  draft: Plan,
  today: string,
  own?: ReadonlySet<string>
): DraftReview => {
  const now = dateOf(today)
  const before = named(current.phases)
  const after = named(draft.phases)
  const pairs = pairPhases(before, after)
  const kept = new Set(pairs.values())
  const movedOf = new Set<PlannedPhase>()
  const moved: MovedPhase[] = []
  const same: DraftReview['same'][number][] = []
  const changed = changedDays(current, draft, today)
  const exercises = planExerciseChanges(current, draft, today, own)
  after.forEach((each, index) => {
    const was = pairs.get(each)
    if (was === undefined) {
      movedOf.add(each.phase)
      moved.push({
        index,
        name: each.name,
        tag: 'New',
        now: `${spanOf(each.phase, now)} · ${weeksText(each.phase)}`,
        was: '',
      })
    } else if (
      was.phase.startsOn !== each.phase.startsOn ||
      was.phase.endsOn !== each.phase.endsOn
    ) {
      movedOf.add(each.phase)
      movedOf.add(was.phase)
      moved.push({
        index,
        name: each.name,
        tag: tagOf(each.phase, was.phase),
        now: `${spanOf(each.phase, now)} · ${weeksText(each.phase)}`,
        was: `was ${spanOf(was.phase, now)} · ${weeksText(was.phase)}`,
      })
    } else
      same.push({
        name: each.name,
        days: dayCount(
          changed.filter(
            (day) => each.phase.startsOn <= day && day <= each.phase.endsOn
          ).length
        ),
      })
  })
  for (const each of before)
    if (!kept.has(each)) {
      movedOf.add(each.phase)
      moved.push({
        index: undefined,
        name: each.name,
        tag: 'Dropped',
        now: `Was ${spanOf(each.phase, now)}`,
        was: '',
      })
    }

  const all = [...current.phases, ...draft.phases]
  const first = all.reduce(
    (min, { startsOn }) => (startsOn < min ? startsOn : min),
    all[0]?.startsOn ?? today
  )
  const last = all.reduce(
    (max, { endsOn }) => (endsOn > max ? endsOn : max),
    all[0]?.endsOn ?? today
  )
  const span = daysBetween(first, last) + 1
  const lane = (
    phases: readonly { name: string; phase: PlannedPhase }[],
    side: string
  ) =>
    phases.map(({ name, phase }, index) => ({
      key: `${side}-${index}`,
      name,
      left: (100 * daysBetween(first, phase.startsOn)) / span,
      width: (100 * (daysBetween(phase.startsOn, phase.endsOn) + 1)) / span,
      changed: movedOf.has(phase),
    }))

  const hoursNow = averageHours(draft, today)
  const hoursWas = averageHours(current, today)
  return {
    lanes: { now: lane(before, 'now'), draft: lane(after, 'draft') },
    ends: {
      from: MONTHS[dateOf(first).getMonth()] ?? '',
      to: MONTHS[dateOf(last).getMonth()] ?? '',
    },
    moved,
    same,
    days: changed.length,
    exercises: exercises.changes.map((change) => ({
      ...exerciseChangeRow(change, change.varies),
      key: change.key,
      when: repeatedWhen(change, today),
    })),
    ownDropped: ownDroppedLine(exercises.ownDropped, today),
    hours:
      hoursNow === undefined || hoursWas === undefined || hoursNow === hoursWas
        ? undefined
        : { now: formatHours(hoursNow), was: formatHours(hoursWas) },
  }
}

export interface ComparedWeek {
  readonly startsOn: string
  /** "Week 4", its place in the Draft's Phase. */
  readonly name: string
  readonly dates: string
  readonly hours: string
  /** "was 5 h", or empty when the time is the same. */
  readonly was: string
  readonly minutes: WeekMinutes
  /** The current plan's minutes that Week, or undefined when it had none planned there. */
  readonly wasMinutes: WeekMinutes | undefined
  readonly changed: boolean
  readonly note: string
}

export interface ComparedPhase {
  readonly name: string
  readonly now: string
  /** "was 1 December to 25 January · 8 weeks", or empty when its days are the same. */
  readonly was: string
  readonly weeks: readonly ComparedWeek[]
}

const on = (workouts: readonly ListedWorkout[], day: string) =>
  workouts.filter(({ date }) => date === day)

/**
 * One of the Draft's Phases week by week against the current plan, by the
 * calendar: a Week compares with whatever the current plan has on its days,
 * even when that sits in another Phase.
 */
export const comparePhase = (
  current: Plan,
  draft: Plan,
  index: number,
  today: string
): ComparedPhase | undefined => {
  const after = named(draft.phases)
  const each = after[index]
  if (each === undefined) return undefined
  const now = dateOf(today)
  const was = pairPhases(named(current.phases), after).get(each)
  const old = new Map(
    named(current.phases).flatMap(({ name, phase }) =>
      phase.weeks.map(
        (week, at) => [week.startsOn, { week, name, at }] as const
      )
    )
  )
  const wasWorkouts = workoutsOf(current)
  const nowWorkouts = workoutsOf(draft)
  const weeks = each.phase.weeks.map((week, at): ComparedWeek => {
    const before = old.get(week.startsOn)
    const changedCount = Array.from({ length: 7 }, (_, day) =>
      addDays(week.startsOn, day)
    ).filter(
      (day) => !sameDay(on(wasWorkouts, day), on(nowWorkouts, day))
    ).length
    const sameTime =
      before !== undefined && before.week.minutes === week.minutes
    const note =
      before === undefined
        ? 'New week'
        : before.name !== each.name
          ? `Was ${before.name} week ${before.at + 1}`
          : changedCount > 0 && week.workouts.length === 0
            ? 'No workouts'
            : dayCount(changedCount)
    return {
      startsOn: week.startsOn,
      name: `Week ${at + 1}`,
      dates: formatDays(
        dateOf(week.startsOn),
        dateOf(addDays(week.startsOn, 6)),
        now
      ),
      hours: weekHours(week),
      was:
        before === undefined || sameTime ? '' : `was ${weekHours(before.week)}`,
      minutes: minutesOf(week),
      wasMinutes: before === undefined ? undefined : minutesOf(before.week),
      changed: note !== 'Same',
      note,
    }
  })
  return {
    name: each.name,
    now: `${spanOf(each.phase, now)} · ${weeksText(each.phase)}`,
    was:
      was === undefined
        ? 'New in this draft'
        : was.phase.startsOn === each.phase.startsOn &&
            was.phase.endsOn === each.phase.endsOn
          ? ''
          : `was ${spanOf(was.phase, now)} · ${weeksText(was.phase)}`,
    weeks,
  }
}

export interface DaySide {
  readonly key: string
  readonly sport: PlannedWorkout['sport']
  readonly title: string
  readonly detail: string
}

export interface ComparedDay {
  readonly day: string
  /** "Mon 29 Dec". */
  readonly label: string
  readonly now: readonly DaySide[]
  readonly was: readonly DaySide[]
  readonly changed: boolean
  /** Whether more changes than exercises, so what the day was is worth showing whole. */
  readonly workoutsChange: boolean
  /** The exercises that change in the day's Workouts. */
  readonly exercises: readonly ExerciseChangeRow[]
  /** Whether the Athlete changed these exercises themselves, which the Draft drops. */
  readonly ownDropped: boolean
}

/** A Week's seven days in the Draft against the current plan, Monday first. */
export const compareWeek = (
  current: Plan,
  draft: Plan,
  monday: string,
  goalEvents: readonly GoalEventFacts[],
  today: Date,
  own: ReadonlySet<string> = new Set()
): ComparedDay[] => {
  const events = new Map(goalEvents.map((event) => [event.id, event]))
  const sides = (workouts: readonly PlannedWorkout[], day: string) =>
    workouts.map((workout, at): DaySide => {
      const event =
        workout.goalEventId === null
          ? undefined
          : events.get(workout.goalEventId)
      return {
        key: `${day}-${at}`,
        sport: workout.sport,
        title: workoutTitle(workout, event?.name),
        detail: workoutDetail(workout, event?.priority),
      }
    })
  const was = workoutsOf(current)
  const now = workoutsOf(draft)
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index)
    const before = on(was, day)
    const after = on(now, day)
    const altered = after.flatMap((workout) => {
      const old = sameWorkoutIn(was, workout)
      const diff = compareExercises(old?.exercises ?? [], workout.exercises)
      return changesExercises(diff) ? [{ id: old?.id, diff }] : []
    })
    return {
      day,
      label: formatDay(dateOf(day), today),
      now: sides(after, day),
      was: sides(before, day),
      changed: !sameDay(before, after),
      workoutsChange: !sameWorkouts(before, after),
      exercises: altered.flatMap(({ diff }) => [
        ...diff.changes.map((change) => exerciseChangeRow(change)),
        ...(diff.reordered
          ? [exerciseChangeRow({ now: undefined, was: undefined })]
          : []),
      ]),
      ownDropped: altered.some(({ id }) => id !== undefined && own.has(id)),
    }
  })
}

/** "29 December to 4 January", the Week's days, and its place in the Draft. */
export const weekTitle = (
  draft: Plan,
  monday: string,
  today: string
): { readonly dates: string; readonly place: string } => {
  const names = named(draft.phases)
  const found = names.flatMap(({ name, phase }) =>
    phase.weeks.flatMap((week, at) =>
      week.startsOn === monday ? [`${name} week ${at + 1}`] : []
    )
  )
  return {
    dates: formatDays(
      dateOf(monday),
      dateOf(addDays(monday, 6)),
      dateOf(today)
    ),
    place: found[0] ?? 'Outside the draft',
  }
}
