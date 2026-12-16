import {
  type Condition,
  conditionOn,
  type Forecast,
  type Reason,
  type SeasonPlan,
  type Week,
  type Workout,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

import type { WorkoutChange } from './proposal'
import { daysBefore } from './season-plan'
import { keyedWorkoutsOf } from './workouts'

/*
 * A Scenario's plan is the current Season Plan with only the what-if's own
 * effect made, from the day after today: what the engine plans differently
 * with the change than without it. So it shows nothing the Athlete did not
 * ask about, and it is exactly the plan a Proposal of it makes.
 */

// The same Workout whatever key it carries, which only a Proposal's changes set.
const sameWorkout = (a: Workout, b: Workout): boolean => {
  const { key: _a, ...left } = a as Workout & { key?: string }
  const { key: _b, ...right } = b as Workout & { key?: string }
  return canonical(left) === canonical(right)
}

/**
 * The changes that make, in `current`, what planning with the what-if
 * changes from planning without it, `base` and `scenario` both planned from
 * the same inputs and first day, on the days after `from` only, which is
 * today or later, since today's Workout may be on the watch or done, and up
 * to `until` when given. A Workout the engine plans
 * outside `current`'s Weeks has no place to go, so it is left out.
 */
export const scenarioChanges = (
  current: SeasonPlan,
  base: SeasonPlan,
  scenario: SeasonPlan,
  from: string,
  until?: string
): WorkoutChange[] => {
  const ahead = (plan: SeasonPlan) =>
    new Map(
      keyedWorkoutsOf(plan)
        .filter(
          ({ workout }) =>
            workout.date > from &&
            (until === undefined || workout.date <= until)
        )
        .map(({ key, workout }) => [key, workout])
    )
  const now = ahead(current)
  const before = ahead(base)
  const after = ahead(scenario)
  const weeks = current.phases.flatMap((phase) => phase.weeks)
  const inPlan = (date: string) =>
    weeks.some(
      (week) => week.startsOn <= date && date <= daysBefore(week.startsOn, -6)
    )
  const changes: WorkoutChange[] = []
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key)
    const will = after.get(key)
    if (was !== undefined && will !== undefined && sameWorkout(was, will))
      continue
    if (will !== undefined && !inPlan(will.date)) continue
    const there = now.has(key) ? key : null
    if (there === null && will === undefined) continue
    changes.push({ before: there, after: will ?? null })
  }
  return changes
}

/** What a Week holds: its Training Load and its minutes in all and of each Sport. */
export interface WeekTotals {
  readonly trainingLoad: number
  readonly minutes: number
  readonly running: number
  readonly cycling: number
  readonly strength: number
}

const totalsOf = (week: Week): WeekTotals => {
  const of = (sport: string) =>
    week.workouts.reduce(
      (sum, w) =>
        w.kind !== 'goal-event' && w.sport === sport ? sum + w.minutes : sum,
      0
    )
  return {
    trainingLoad: week.trainingLoad,
    minutes: week.minutes,
    running: of('running'),
    cycling: of('cycling'),
    strength: of('strength'),
  }
}

/** One Week of the plan as it is beside the Scenario's, with the engine's reasons for the Scenario's Week when it changes. */
export interface ScenarioWeek {
  readonly startsOn: string
  readonly changed: boolean
  readonly before: WeekTotals
  readonly after: WeekTotals
  readonly reasons: readonly Reason[]
}

/**
 * Each Week from the one holding the day after today, as the current plan
 * has it and as the Scenario's has it; both hold the same Weeks, since a
 * change never adds one.
 */
export const scenarioWeeks = (
  current: SeasonPlan,
  shown: SeasonPlan,
  scenario: SeasonPlan,
  today: string
): ScenarioWeek[] => {
  const weeksOf = (plan: SeasonPlan) => plan.phases.flatMap((p) => p.weeks)
  const shownWeeks = new Map(weeksOf(shown).map((w) => [w.startsOn, w]))
  const planned = new Map(weeksOf(scenario).map((w) => [w.startsOn, w]))
  return weeksOf(current)
    .filter((week) => daysBefore(week.startsOn, -6) > today)
    .map((week) => {
      const after = shownWeeks.get(week.startsOn) ?? week
      const changed = canonical(after.workouts) !== canonical(week.workouts)
      return {
        startsOn: week.startsOn,
        changed,
        before: totalsOf(week),
        after: totalsOf(after),
        reasons: changed ? (planned.get(week.startsOn)?.reasons ?? []) : [],
      }
    })
}

/** Fitness, Fatigue and Form the morning of a Goal Event: Activities up to today, then the plan's Workouts after it. */
export const conditionAt = (
  done: readonly { readonly on: string; readonly trainingLoad: number }[],
  plan: SeasonPlan,
  today: string,
  goalEventDate: string
): Condition | null =>
  conditionOn(
    [
      ...done
        .filter(({ on }) => on <= today)
        .map(({ on, trainingLoad }) => ({ day: on, trainingLoad })),
      ...keyedWorkoutsOf(plan).flatMap(({ workout }) =>
        workout.kind !== 'goal-event' &&
        today < workout.date &&
        workout.date < goalEventDate
          ? [{ day: workout.date, trainingLoad: workout.trainingLoad }]
          : []
      ),
    ],
    daysBefore(goalEventDate, 1)
  )

/** How a Goal Event would go on one plan: its Form that morning and its Forecast. */
export interface GoalEventOutlook {
  readonly condition: Condition | null
  readonly forecast: Forecast
}

/** A Goal Event ahead on the plan as it is and on the Scenario's. */
export interface ScenarioGoalEvent {
  readonly goalEventId: string
  readonly before: GoalEventOutlook
  readonly after: GoalEventOutlook
}
