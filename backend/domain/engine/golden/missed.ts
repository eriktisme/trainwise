import {
  buildBackGradually,
  type PlanInput,
  planSeason,
  resolveMissed,
  type SeasonPlan,
  type Week,
  type Workout,
} from '@/domain/engine'

import { dayNumber, dayOf } from '../days'
import { withChanges } from '../options'
import { reasonsText, workoutText } from '../render'
import { SCENARIOS } from './scenarios'

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

/** One day's Missed Workouts, answered the day after, and the plan before and after. */
export interface MissedDay {
  readonly today: string
  readonly before: SeasonPlan
  readonly after: SeasonPlan
  readonly resolved: ReturnType<typeof resolveMissed>
}

/**
 * The season with every fourth Workout missed, as the time-crunched Synthetic
 * Athlete misses about 1 in 4, each day's answered the morning after and its
 * Proposal approved, with the trims `draftProposal` adds. A Workout put in a
 * later one's place can be missed in turn, so nothing piling up shows.
 */
export const missEveryFourth = (input: PlanInput): MissedDay[] => {
  let plan = planSeason(input)
  const days: MissedDay[] = []
  let count = 0
  const last = weeksOf(plan).at(-1)?.startsOn ?? plan.startsOn
  for (let n = dayNumber(plan.startsOn); n <= dayNumber(last) + 6; n++) {
    const onDay = weeksOf(plan)
      .flatMap((week) => week.workouts)
      .filter((workout) => workout.date === dayOf(n))
    const missed = onDay.filter(() => ++count % 4 === 0)
    if (missed.length === 0) continue
    const today = dayOf(n + 1)
    const resolved = resolveMissed(input, plan, missed, today)
    const changed = withChanges(plan, resolved.changes)
    const trims = buildBackGradually(input, plan, changed)
    const after = withChanges(plan, [...resolved.changes, ...trims])
    days.push({ today, before: plan, after, resolved })
    plan = after
  }
  return days
}

const line = (workout: Workout) => workoutText(workout).trim()

/** The time-crunched season's Missed Workouts and how each was answered, as text, for the golden file. */
export const renderMissedSeason = (): string =>
  missEveryFourth(SCENARIOS['time-crunched'] as PlanInput)
    .map(({ today, resolved }) =>
      [
        `answered ${today}`,
        ...resolved.resolutions.flatMap(({ missed, reason }) => [
          `  missed ${line(missed)}`,
          `   ${reasonsText([reason])}`,
        ]),
        ...resolved.changes.flatMap(({ from, to }) => [
          `  - ${line(from)}`,
          `  + ${line(to)}`,
        ]),
      ].join('\n')
    )
    .join('\n\n') + '\n'
