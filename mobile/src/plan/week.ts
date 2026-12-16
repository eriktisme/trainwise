import type {
  PlannedExercise,
  PlannedPhase,
  PlannedReason,
  PlannedWorkout,
  Sport,
} from '@repo/contracts'

import { formatDays, formatDuration, formatHours } from '@/format/format'
import { sportLabel } from '@/ui/sport'

import { addDays, dateOf, dayOf, daysBetween } from './days'
import { phaseNames } from './season'
import type { GoalEventFacts } from './season'
import { workoutDetail, workoutTitle } from './workout'
import { missedLines } from './workout-reasons'

/** Every Week of the season in order, with the Phase it belongs to, and each strength Workout with its exercises. */
export const weeksOf = (
  phases: readonly PlannedPhase[],
  exerciseLists: readonly (readonly PlannedExercise[])[] = []
) => {
  const names = phaseNames(phases)
  return phases.flatMap((phase, index) =>
    phase.weeks.map((week, at) => ({
      ...week,
      workouts: week.workouts.map((workout) => ({
        ...workout,
        exercises:
          workout.exerciseList === undefined
            ? []
            : (exerciseLists[workout.exerciseList] ?? []),
      })),
      phase: names[index] ?? phase.kind,
      number: at + 1,
      of: phase.weeks.length,
    }))
  )
}

export type SeasonWeek = ReturnType<typeof weeksOf>[number]

/** The Week today is in, or the first one when the season starts later, or the last once it is over. */
export const weekOfToday = (
  weeks: readonly SeasonWeek[],
  today: string
): number => {
  const at = weeks.findIndex(
    (week) => week.startsOn <= today && today < addDays(week.startsOn, 7)
  )
  if (at !== -1) return at
  const first = weeks[0]
  return first === undefined || today < first.startsOn ? 0 : weeks.length - 1
}

/** The days a Season Plan covers, from the day it starts to the end of its last Phase. */
export interface SeasonSpan {
  readonly startsOn: string
  readonly endsOn: string
}

export const seasonSpanOf = (plan: {
  readonly startsOn: string
  readonly phases: readonly PlannedPhase[]
}): SeasonSpan => ({
  startsOn: plan.startsOn,
  endsOn: plan.phases[plan.phases.length - 1]?.endsOn ?? plan.startsOn,
})

/** Whether today comes before the season, during it, or after it is over. */
export const seasonPlace = (
  season: SeasonSpan,
  today: string
): 'before' | 'during' | 'over' => {
  if (today < season.startsOn) return 'before'
  return today > season.endsOn ? 'over' : 'during'
}

const SHARE_SPORTS = ['running', 'cycling', 'strength'] as const

const SHARE_NAMES: Readonly<Record<(typeof SHARE_SPORTS)[number], string>> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
}

/** Each Sport's share of the Week's Training Load, in whole percent, largest remainder first so they add up to 100. */
export const loadShares = (
  workouts: readonly PlannedWorkout[]
): { readonly sport: Sport; readonly percent: number }[] => {
  const load = (sport: Sport) =>
    workouts
      .filter((each) => each.sport === sport)
      .reduce((sum, each) => sum + (each.trainingLoad ?? 0), 0)
  const loads = SHARE_SPORTS.map((sport) => ({ sport, load: load(sport) }))
  const total = loads.reduce((sum, each) => sum + each.load, 0)
  if (total === 0) return []
  const exact = loads.map((each) => ({
    ...each,
    percent: Math.floor((100 * each.load) / total),
    rest: ((100 * each.load) / total) % 1,
  }))
  let left = 100 - exact.reduce((sum, each) => sum + each.percent, 0)
  // Hermes has no toSorted, so a copy is sorted in place.
  const byRest = [...exact]
  byRest.sort((a, b) => b.rest - a.rest)
  for (const each of byRest) {
    if (left === 0) break
    each.percent += 1
    left -= 1
  }
  return exact
    .filter((each) => each.load > 0)
    .map(({ sport, percent }) => ({ sport, percent }))
}

/** "Run 52% · Ride 38% · Strength 10% of the week's load." */
export const describeShares = (
  shares: readonly { readonly sport: Sport; readonly percent: number }[]
): string =>
  shares.length === 0
    ? 'No training planned this week.'
    : `${shares
        .map(
          ({ sport, percent }) =>
            `${SHARE_NAMES[sport as keyof typeof SHARE_NAMES] ?? sport} ${percent}%`
        )
        .join(' · ')} of the week's load.`

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const LONG_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

/**
 * How a Workout went: done once an Activity matched to it, or named in the
 * Athlete's answer, reaches the phone, and missed once TrainWise marked it so.
 */
export type WorkoutStatus = 'today' | 'done' | 'missed' | undefined

/** What the Athlete did against the plan, as the phone holds it. */
export interface WeekTrack {
  /** The IDs of the Workouts an Activity carried out. */
  readonly done: ReadonlySet<string>
  /** The Workouts TrainWise marked missed, by ID, with how it answered each without a Proposal. */
  readonly missed: ReadonlyMap<string, readonly PlannedReason[]>
  /** The Athlete's Activities; one that carried out no Workout shows on its day, waiting for an answer or as extra training. */
  readonly activities: readonly {
    readonly id: string
    readonly sport: Sport
    readonly name: string
    readonly startedAt: Date
    readonly durationSeconds: number
    readonly match: { readonly status: string } | null
  }[]
}

/** An Activity on the day that carried out no Workout. */
export interface WaitingActivity {
  readonly id: string
  readonly sport: Sport
  readonly title: string
  readonly detail: string
}

export interface DayWorkout {
  readonly key: string
  /** The ID its own screen opens by, or undefined for a Goal Event's day and a Workout from an older API. */
  readonly opens: string | undefined
  readonly sport: Sport
  readonly title: string
  readonly detail: string
  readonly status: WorkoutStatus
  /** How TrainWise answered it once missed, such as not made up; undefined until it says. */
  readonly missedNote: string | undefined
}

export interface WeekDay {
  readonly day: string
  readonly weekday: string
  readonly longWeekday: string
  readonly date: number
  readonly isToday: boolean
  /** Whether the Season Plan covers the day, so a day before or after it never reads as rest. */
  readonly place: 'before' | 'during' | 'over'
  /** Empty on a rest day. */
  readonly workouts: readonly DayWorkout[]
  /** Activities waiting for the Athlete to say what they were. */
  readonly waiting: readonly WaitingActivity[]
  /** Activities the Athlete said were extra training, which count towards the time done like any other. */
  readonly extra: readonly WaitingActivity[]
}

// Done wins: an Activity arriving late takes its Workout back from missed.
const statusOf = (
  id: string | undefined,
  day: string,
  today: string,
  done: ReadonlySet<string>,
  missed: ReadonlyMap<string, unknown>
): WorkoutStatus => {
  if (id !== undefined && done.has(id)) return 'done'
  if (id !== undefined && missed.has(id)) return 'missed'
  return day === today ? 'today' : undefined
}

const unplannedOn = (
  activities: WeekTrack['activities'],
  day: string,
  status: 'unmatched' | 'extra'
): WaitingActivity[] =>
  activities
    .filter(
      (activity) =>
        activity.match?.status === status && dayOf(activity.startedAt) === day
    )
    .map((activity) => ({
      id: activity.id,
      sport: activity.sport,
      title: activity.name,
      detail: `${sportLabel[activity.sport]} · ${formatDuration(activity.durationSeconds)}`,
    }))

/** The Week's seven days, Monday first, each with its Workouts and the Activities waiting for an answer. */
export const daysOf = (
  week: SeasonWeek,
  goalEvents: readonly GoalEventFacts[],
  today: string,
  season: SeasonSpan,
  { done, missed, activities }: WeekTrack
): WeekDay[] => {
  const events = new Map(goalEvents.map((event) => [event.id, event]))
  return WEEKDAYS.map((weekday, index) => {
    const day = addDays(week.startsOn, index)
    const workouts = week.workouts
      .filter((each) => each.date === day)
      .map((workout, at): DayWorkout => {
        const event =
          workout.goalEventId === null
            ? undefined
            : events.get(workout.goalEventId)
        const status = statusOf(workout.id, day, today, done, missed)
        return {
          key: `${day}-${at}`,
          opens: workout.kind === 'goal-event' ? undefined : workout.id,
          sport: workout.sport,
          title: workoutTitle(workout, event?.name),
          // The Sport by name, so its colour is never the only way to tell.
          detail: `${sportLabel[workout.sport]} · ${workoutDetail(workout, event?.priority)}`,
          status,
          missedNote:
            status === 'missed' && workout.id !== undefined
              ? missedLines(missed.get(workout.id) ?? [], workout.sport)[0]
              : undefined,
        }
      })
    return {
      day,
      weekday,
      longWeekday: LONG_WEEKDAYS[index] ?? weekday,
      date: dateOf(day).getDate(),
      isToday: day === today,
      place: seasonPlace(season, day),
      workouts,
      waiting: unplannedOn(activities, day, 'unmatched'),
      extra: unplannedOn(activities, day, 'extra'),
    }
  })
}

/** "12 to 18 January", the Week's days. */
export const weekSpan = (week: SeasonWeek, today: string): string =>
  formatDays(
    dateOf(week.startsOn),
    dateOf(addDays(week.startsOn, 6)),
    dateOf(today)
  )

/** "9 h 30 planned · load 520", or "Nothing planned" for a Week with no Workouts. */
export const weekTotals = (week: SeasonWeek): string =>
  week.workouts.length === 0
    ? 'Nothing planned'
    : `${formatDuration(week.minutes * 60)} planned · load ${Math.round(week.trainingLoad)}`

/** Whether the Week has begun, so time already trained in it means something. */
export const hasBegun = (week: SeasonWeek, today: string): boolean =>
  daysBetween(week.startsOn, today) >= 0

/** An Activity as far as the time trained counts it. */
export interface TrainedActivity {
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly match: { readonly status: string } | null
}

/**
 * The Activities that count as the Week's training: on its days the Season
 * Plan covers, the same days its planned time comes from, and never one the
 * Athlete said was not training.
 */
export const trainedIn = <A extends TrainedActivity>(
  activities: readonly A[],
  week: { readonly startsOn: string },
  season: SeasonSpan
): A[] => {
  const end = addDays(week.startsOn, 7)
  return activities.filter(({ startedAt, match }) => {
    const day = dayOf(startedAt)
    return (
      week.startsOn <= day &&
      day < end &&
      seasonPlace(season, day) === 'during' &&
      match?.status !== 'not-training'
    )
  })
}

/** The time the Athlete trained in the Week, from the Activities `trainedIn` counts, in seconds. */
export const doneSeconds = (
  activities: readonly TrainedActivity[],
  week: { readonly startsOn: string },
  season: SeasonSpan
): number =>
  trainedIn(activities, week, season).reduce(
    (sum, { durationSeconds }) => sum + durationSeconds,
    0
  )

/** "6 h 10 of 9 h 30", or with no time planned, "3 h 00 done", never against a planned 0 min. */
export const doneOfPlanned = (
  done: number,
  week: Pick<SeasonWeek, 'workouts' | 'minutes'>
): string => {
  if (week.minutes > 0)
    return `${formatDuration(done)} of ${formatDuration(week.minutes * 60)}`
  if (done > 0) return `${formatDuration(done)} done`
  return week.workouts.length === 0 ? 'Nothing planned' : 'Nothing done yet'
}

const SHORT_DAYS: Readonly<Record<string, string>> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
  sunday: 'Sun',
}

/** "Up to 10 h · 4 days · doubles Thu · gym", what the plan fits into. */
export const describeAvailability = (availability: {
  readonly hoursPerWeek: number
  readonly preferredDays: readonly { readonly day: string }[]
  readonly doubleDays: readonly string[]
  readonly gymAccess: boolean
}): string =>
  [
    `Up to ${formatHours(availability.hoursPerWeek)}`,
    `${availability.preferredDays.length} ${availability.preferredDays.length === 1 ? 'day' : 'days'}`,
    availability.doubleDays.length === 0
      ? null
      : `doubles ${availability.doubleDays.map((day) => SHORT_DAYS[day] ?? day).join(', ')}`,
    availability.gymAccess ? 'gym' : null,
  ]
    .filter((part) => part !== null)
    .join(' · ')
