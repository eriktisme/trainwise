import type { InterruptionType, PlannedWorkout } from '@repo/contracts'

import { formatDay, formatDuration, formatWeekday } from '@/format/format'
import type { Finished } from '@/home/today-plan'
import { todayOf, type TodayWorkout } from '@/home/today'
import { workoutResult } from '@/home/today-result'
import { addDays, dateOf, dayOf } from '@/plan/days'
import type { GoalEventFacts } from '@/plan/season'
import type { DeliveryRow } from '@/plan/watch'
import { type WeekTrack, weeksOf } from '@/plan/week'
import { workoutDetail, workoutTitle } from '@/plan/workout'
import {
  intensityStrip,
  type SharedSteps,
  stepsOf,
  watchLine,
} from '@/plan/workout-detail'
import { TIME_OFF_WHY } from '@/plan/workout-reasons'
import { TYPE_NAMES } from '@/time-off/rules'
import { sportLabel } from '@/ui/sport'

import { SIGNED_OUT, type TodayProps, type WidgetNext } from './widget-props'

/** How many days ahead the app writes, one entry for each, so the day turns over with the app closed. */
export const WIDGET_DAYS = 7

const NO_PLAN: TodayProps = {
  ...SIGNED_OUT,
  eyebrow: '',
  title: 'No plan yet',
  line: 'Open TrainWise to plan your season.',
}

const REST_WHY = 'Rest is when your body absorbs the training.'

type Plan = Parameters<typeof todayOf>[0] & SharedSteps

/** Everything on the phone the widget's days are made from, as Home reads it. */
export interface WidgetFacts {
  /** The current Season Plan, or undefined before one is approved. */
  readonly plan: Plan | undefined
  readonly goalEvents: readonly GoalEventFacts[]
  readonly missed: WeekTrack['missed']
  readonly timeOff: readonly {
    readonly type: InterruptionType
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
  readonly activities: readonly Pick<
    Finished,
    | 'sport'
    | 'durationSeconds'
    | 'trainingLoad'
    | 'effort'
    | 'match'
    | 'workoutId'
  >[]
  readonly deliveries: readonly DeliveryRow[]
}

/** The one of a day's Workouts the widget shows: the first still to do, or the first once all are done. */
export const shownWorkout = (
  workouts: readonly TodayWorkout[]
): TodayWorkout | undefined =>
  workouts.find((each) => each.status !== 'done') ?? workouts[0]

const short = (day: string) => formatWeekday(dateOf(day)).slice(0, 3)

const nextAfter = (
  plan: Plan,
  names: ReadonlyMap<string, string>,
  day: string
): WidgetNext | undefined => {
  const next = weeksOf(plan.phases, plan.exerciseLists)
    .flatMap((week) => week.workouts)
    .find((workout) => workout.date > day)
  if (next === undefined) return undefined
  return {
    when: next.date === addDays(day, 1) ? 'Tomorrow' : short(next.date),
    sport: sportLabel[next.sport],
    title: workoutTitle(
      next,
      next.goalEventId === null ? undefined : names.get(next.goalEventId)
    ),
    ...(next.kind === 'goal-event' || next.minutes === null
      ? {}
      : { minutes: formatDuration(next.minutes * 60) }),
  }
}

// "55 min · 4 × 8 min" and "Z4" apart, since only the medium size has room for the Zone.
const timeAndTarget = (
  workout: PlannedWorkout,
  priority: string | undefined
): { line: string; target?: string } => {
  const detail = workoutDetail(workout, priority)
  const target = workout.zone === null ? undefined : `Z${workout.zone}`
  return target !== undefined && detail.endsWith(` · ${target}`)
    ? { line: detail.slice(0, -` · ${target}`.length), target }
    : { line: detail }
}

const dayProps = (
  facts: WidgetFacts & { readonly plan: Plan },
  day: string,
  done: ReadonlySet<string>
): TodayProps => {
  const { plan, goalEvents, missed, timeOff } = facts
  const names = new Map(goalEvents.map((event) => [event.id, event.name]))
  const today = todayOf(plan, goalEvents, day, { done, missed })
  const next = nextAfter(plan, names, day)
  if (today.kind === 'before')
    return {
      ...NO_PLAN,
      title: `Your plan starts ${formatDay(dateOf(today.startsOn), dateOf(day))}`,
      line: 'Until then, train as you like.',
    }
  if (today.kind === 'over')
    return {
      ...NO_PLAN,
      title: 'Your season is over',
      line: 'Draft your next one on the Plan tab.',
    }
  const workout =
    today.kind === 'training' ? shownWorkout(today.workouts) : undefined
  if (workout === undefined) {
    // Time off over the day, so a day off while injured never reads as rest.
    const away = timeOff.find(
      ({ startsOn, endsOn }) =>
        startsOn <= day && (endsOn === null || endsOn >= day)
    )
    return {
      ...NO_PLAN,
      kind: 'rest',
      eyebrow: 'Today',
      title: away === undefined ? 'Rest day' : TYPE_NAMES[away.type],
      line: away === undefined ? REST_WHY : TIME_OFF_WHY[away.type],
      ...(next === undefined ? {} : { next }),
    }
  }
  const { planned } = workout
  const count =
    today.kind === 'training' && today.workouts.length > 1
      ? ` · ${today.workouts.indexOf(workout) + 1} of ${today.workouts.length}`
      : ''
  const priority = goalEvents.find(
    ({ id }) => id === planned.goalEventId
  )?.priority
  const detail = timeAndTarget(planned, priority)
  const steps = stepsOf(planned, plan)
  const watch = watchLine(
    planned,
    facts.deliveries.find(({ workoutId }) => workoutId === planned.id),
    // Only a Workout already on the watch is said, and losing the Connection never takes it off.
    { today: day, done, connected: true }
  )
  const shown = {
    sport: planned.sport,
    eyebrow: `Today · ${sportLabel[planned.sport]}${count}`,
    title: workout.title,
    ...detail,
    bars:
      steps === undefined
        ? []
        : intensityStrip(steps).bars.map(({ minutes, level, work }) => ({
            minutes,
            level,
            work,
          })),
    ...(next === undefined ? {} : { next }),
  }
  const activity =
    workout.status === 'done'
      ? facts.activities.find(({ workoutId }) => workoutId === planned.id)
      : undefined
  if (activity === undefined)
    return {
      ...shown,
      kind: 'planned',
      ...(watch?.tone === 'positive' ? { watch: watch.text } : {}),
    }
  // Home's own result row, cut where the sizes need it: "Done as planned · 4 of 4 blocks on pace" and "56 min of 55 · load 68 of 65 · felt 4".
  const result = workoutResult(activity)
  const [headline = result.status, ...blocks] = result.status.split(' · ')
  const [time = '', ...rest] = result.facts.split(' · ')
  const compare = [
    ...blocks,
    ...rest.filter((part) => part.startsWith('load ')),
  ].join(' · ')
  return {
    ...shown,
    kind: 'done',
    result: {
      headline,
      positive: result.tone === 'positive',
      time,
      ...(compare === '' ? {} : { compare }),
    },
  }
}

/**
 * The widget's timeline: one entry for each of the next `WIDGET_DAYS` days,
 * from local midnight, so the day turns over without the app. A day after
 * the one it was written on says how old it is, since a Workout done that
 * day shows only once the app has had an Update.
 */
export const widgetTimeline = (
  facts: WidgetFacts,
  now: Date
): { readonly date: Date; readonly props: TodayProps }[] => {
  const written = dayOf(now)
  const done = new Set(
    facts.activities.flatMap(({ workoutId }) => workoutId ?? [])
  )
  return Array.from({ length: WIDGET_DAYS }, (_, at) => {
    const day = addDays(written, at)
    const { plan } = facts
    const props =
      plan === undefined ? NO_PLAN : dayProps({ ...facts, plan }, day, done)
    return {
      date: dateOf(day),
      props:
        at === 0 || props === NO_PLAN
          ? props
          : { ...props, asOf: `As of ${short(written)}` },
    }
  })
}

/** The ID of the Workout the widget shows for the day, which tapping it opens; undefined on a rest day, a Goal Event's day or with no plan. */
export const shownWorkoutId = (
  plan: Plan | undefined,
  day: string,
  track: Omit<WeekTrack, 'activities'>
): string | undefined => {
  if (plan === undefined) return undefined
  const today = todayOf(plan, [], day, track)
  return today.kind === 'training'
    ? shownWorkout(today.workouts)?.opens
    : undefined
}
