import {
  checkChange,
  forecastGoalEvent,
  type GoalEvent,
  planScenario,
  planSeason,
  type Reason,
  type ScenarioChange,
  type SeasonPlan,
  type Violation,
} from '@/domain/engine'

import {
  type ForecastSources,
  forecastInputOf,
  weekOf,
} from '../domain/forecast'
import { tooLarge, type WorkoutChange } from '../domain/proposal'
import { daysBefore } from '../domain/season-plan'
import {
  conditionAt,
  type ScenarioGoalEvent,
  scenarioChanges,
  type ScenarioWeek,
  scenarioWeeks,
} from '../domain/scenario'
import type { ProposalPorts } from './ports'
import {
  draftProposal,
  type ProposalDrafted,
  todayOf,
  withBuildBack,
} from './proposals'
import { inputAt } from './season-plans'

export interface ScenarioPorts extends ProposalPorts {
  /** What a Forecast on `from` to `until` is worked out from. */
  readonly sourcesFor: (from: string, until: string) => Promise<ForecastSources>
}

/** Why a Scenario was not explored, as a code and its numbers, which the app words. */
export interface ScenarioRefused {
  readonly status: 'refused'
  readonly reason: {
    readonly code: string
    readonly params: Readonly<Record<string, string | number>>
  }
  /** The rules the Scenario's plan would break, for `breaks-rules`. */
  readonly violations: readonly Violation[]
}

/** Whether the Scenario can become a Proposal, and why not when it cannot. */
export type ScenarioProposal =
  | { readonly status: 'possible' }
  | {
      readonly status: 'not possible'
      readonly reason: 'no-change' | 'too-large' | 'breaks-rules'
      readonly violations: readonly Violation[]
    }

export interface ScenarioExplored {
  readonly status: 'explored'
  /** The Scenario's Season Plan: the current one with the what-if made, which a Proposal of it makes. */
  readonly plan: SeasonPlan
  readonly weeks: readonly ScenarioWeek[]
  readonly goalEvents: readonly ScenarioGoalEvent[]
  /** The trade-offs the Scenario's season makes that the plan as it is does not, such as two A Goal Events competing. */
  readonly tradeOffs: readonly Reason[]
  readonly proposal: ScenarioProposal
  /** What a Proposal of it changes; the app never sees these, it asks for the Proposal instead. */
  readonly changes: readonly WorkoutChange[]
}

const refusedFor = (
  code: string,
  params: Readonly<Record<string, string | number>> = {},
  violations: readonly Violation[] = []
): ScenarioRefused => ({
  status: 'refused',
  reason: { code, params },
  violations,
})

/** The reason a Proposal made from the Scenario carries, so the app can say which what-if it came from. */
export const scenarioReason = ({
  kind,
  ...params
}: ScenarioChange): Reason => ({
  code: 'scenario',
  params: { change: kind, ...params },
})

/**
 * Explores a what-if on a copy of the current Season Plan and compares the
 * two: Week by Week from the day after today, and Form and the Forecast at
 * each Goal Event ahead. It stores nothing and sends nothing to the watch;
 * asked again, it is worked out again, from the plan and inputs as they are
 * then. One whose plan would break a rule, under the inputs with the change
 * made, says which rather than showing it.
 */
export const exploreScenario = async (
  ports: ScenarioPorts,
  change: ScenarioChange
): Promise<ScenarioExplored | ScenarioRefused> => {
  const current = await ports.seasonPlans.current()
  if (current === null) return refusedFor('no-season-plan')
  const today = await todayOf(ports)
  // From the current Version's own first day, so with nothing changed the engine plans that Version again.
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return refusedFor('no-availability')
  const base = planSeason(input)
  const planned = planScenario(input, change, base, today.date)
  if ('refused' in planned)
    return refusedFor(planned.refused.code, planned.refused.params)
  // Made as drafting a Proposal makes it, later Weeks built back included, so the Proposal is the plan shown.
  const madeAfter = (day: string, scenario: SeasonPlan, from = base) => {
    const changes = scenarioChanges(current.plan, from, scenario, day)
    const made =
      changes.length === 0
        ? { changes, changed: { plan: current.plan } }
        : withBuildBack(input, current.plan, changes, today)
    if (typeof made === 'string') return made
    const shown = made.changed.plan
    return {
      changes,
      made: made.changes,
      shown,
      scenario,
      broken: checkChange(planned.input, current.plan, shown),
    }
  }
  // Today's Week keeps today as planned, which can leave it over a limit the Scenario's own Week keeps, so then it starts the Week after.
  const fromTomorrow = madeAfter(today.date, planned.plan)
  const startingAfter = () => {
    const from = daysBefore(weekOf(today.date), -7)
    const later = planScenario(input, change, base, today.date, from)
    return madeAfter(
      daysBefore(from, 1),
      'refused' in later ? planned.plan : later.plan
    )
  }
  const tried =
    typeof fromTomorrow !== 'string' && fromTomorrow.broken.length > 0
      ? startingAfter()
      : fromTomorrow
  // The current plan may not hold time off added since, so what the what-if changes does not fit it; then the whole season is planned with both.
  const whole =
    typeof tried !== 'string' && tried.broken.length > 0
      ? madeAfter(today.date, planned.plan, current.plan)
      : tried
  const made =
    typeof whole === 'string' || whole.broken.length > 0 ? tried : whole
  if (typeof made === 'string') return refusedFor(made)
  const { changes, shown, broken, scenario } = made
  if (broken.length > 0) return refusedFor('breaks-rules', {}, broken)
  return {
    status: 'explored',
    plan: shown,
    weeks: scenarioWeeks(current.plan, shown, scenario, today.date),
    goalEvents: await goalEventsOn(
      ports,
      planned.input.goalEvents,
      today.date,
      { versionId: current.id, before: current.plan, after: shown }
    ),
    tradeOffs: scenario.tradeOffs.filter(
      (each) =>
        !base.tradeOffs.some(
          (other) => JSON.stringify(other) === JSON.stringify(each)
        )
    ),
    proposal: proposalOf(input, current.plan, shown, made.made, change),
    // Before building back, since drafting builds back again and would otherwise trim twice.
    changes,
  }
}

const proposalOf = (
  input: Parameters<typeof checkChange>[0],
  current: SeasonPlan,
  shown: SeasonPlan,
  changes: readonly WorkoutChange[],
  change: ScenarioChange
): ScenarioProposal => {
  if (changes.length === 0)
    return { status: 'not possible', reason: 'no-change', violations: [] }
  if (tooLarge(changes, [scenarioReason(change)]))
    return { status: 'not possible', reason: 'too-large', violations: [] }
  // A Proposal keeps the Athlete's own inputs, so a plan past the hours they gave cannot be one until they give more.
  const violations = checkChange(input, current, shown)
  return violations.length > 0
    ? { status: 'not possible', reason: 'breaks-rules', violations }
    : { status: 'possible' }
}

const goalEventsOn = async (
  ports: ScenarioPorts,
  goalEvents: readonly GoalEvent[],
  today: string,
  plans: {
    readonly versionId: string
    readonly before: SeasonPlan
    readonly after: SeasonPlan
  }
): Promise<ScenarioGoalEvent[]> => {
  const ahead = goalEvents
    .filter(({ date }) => date > today)
    .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  if (ahead.length === 0) return []
  const sources = await ports.sourcesFor(today, today)
  const outlook = (plan: SeasonPlan, goalEvent: GoalEvent) => ({
    condition: conditionAt(sources.activities, plan, today, goalEvent.date),
    forecast: forecastGoalEvent(
      forecastInputOf(
        { ...sources, plan: { versionId: plans.versionId, plan } },
        today,
        goalEvent
      )
    ),
  })
  return ahead.map((goalEvent) => ({
    goalEventId: goalEvent.id,
    before: outlook(plans.before, goalEvent),
    after: outlook(plans.after, goalEvent),
  }))
}

/** What making a Proposal of a Scenario came to. */
export type ScenarioProposed =
  | ProposalDrafted
  | { readonly status: 'not proposed'; readonly reason: string }

/**
 * Makes the Scenario a Proposal, explored again from the plan as it is now,
 * through the one path every Proposal is drafted on, so approving it makes
 * the plan the Scenario showed. The phone names the ID, so asking again
 * finds the Proposal its first ask drafted.
 */
export const proposeScenario = async (
  ports: ScenarioPorts,
  { id, change }: { readonly id: string; readonly change: ScenarioChange }
): Promise<ScenarioProposed> => {
  await ports.seasonPlans.lock()
  if ((await ports.proposals.find(id)) !== null) return { status: 'drafted' }
  const explored = await exploreScenario(ports, change)
  if (explored.status === 'refused')
    return { status: 'not proposed', reason: explored.reason.code }
  if (explored.proposal.status === 'not possible')
    return { status: 'not proposed', reason: explored.proposal.reason }
  return draftProposal(ports, {
    id,
    changes: explored.changes,
    reasons: [scenarioReason(change)],
  })
}
