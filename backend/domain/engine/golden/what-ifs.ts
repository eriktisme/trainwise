import {
  type PlanInput,
  planScenario,
  planSeason,
  type ScenarioChange,
  type SeasonPlan,
  type Week,
} from '@/domain/engine'

import { reasonsText } from '../render'
import { SCENARIOS } from './scenarios'

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

/** Each what-if PRODUCT.md section 15.2 asks, as it applies to one season. */
export const whatIfsFor = (input: PlanInput): ScenarioChange[] => {
  const plan = planSeason(input)
  const first = input.goalEvents.toSorted((a, b) =>
    a.date < b.date ? -1 : 1
  )[0]
  const third = weeksOf(plan)[2]
  return [
    { kind: 'sport-hours', sport: 'cycling', hours: 2 },
    { kind: 'sport-hours', sport: 'running', hours: -1 },
    ...(third === undefined
      ? []
      : [{ kind: 'miss-week' as const, weekOf: third.startsOn }]),
    ...(first === undefined
      ? []
      : [
          {
            kind: 'goal-event-priority' as const,
            goalEventId: first.id,
            priority: first.priority === 'A' ? ('B' as const) : ('A' as const),
          },
        ]),
    { kind: 'another-strength' },
    { kind: 'less-volume', share: 0.8 },
    {
      kind: 'strength-focus',
      focus:
        input.strengthFocus === 'full body' ? 'lower body' : 'full body',
    },
  ]
}

// A what-if or a refusal, written as a reason is.
const labelled = (
  code: string,
  params: Readonly<Record<string, string | number>>
): string => {
  const parts = Object.entries(params).map(
    ([name, value]) => `${name}=${value}`
  )
  return parts.length === 0 ? code : `${code}(${parts.join(' ')})`
}

const minutesOf = (week: Week, sport: string): number =>
  week.workouts.reduce(
    (sum, w) =>
      w.kind !== 'goal-event' && w.sport === sport ? sum + w.minutes : sum,
    0
  )

const weekText = (before: Week | undefined, after: Week): string => {
  const pair = (of: (week: Week) => number) =>
    before === undefined ? `${of(after)}` : `${of(before)} -> ${of(after)}`
  return `  Week from ${after.startsOn}: load ${pair((w) => w.trainingLoad)}, ${pair((w) => w.minutes)} min (run ${pair((w) => minutesOf(w, 'running'))}, ride ${pair((w) => minutesOf(w, 'cycling'))}, strength ${pair((w) => minutesOf(w, 'strength'))})${reasonsText(after.reasons)}`
}

/**
 * Each Synthetic Athlete's season under each what-if, explored on its first
 * day: only the Weeks the Scenario changes, before and after, or why it
 * cannot be explored, so a changed decision shows as a short diff.
 */
export const renderWhatIfs = (): string =>
  Object.entries(SCENARIOS)
    .flatMap(([key, input]) => {
      const plan = planSeason(input)
      const byStart = new Map(weeksOf(plan).map((w) => [w.startsOn, w]))
      return whatIfsFor(input).map((change) => {
        const { kind, ...params } = change
        const title = `${key}, ${labelled(kind, params)}`
        const scenario = planScenario(input, change, plan, input.startsOn)
        if ('refused' in scenario)
          return `${title}\n  refused ${labelled(scenario.refused.code, scenario.refused.params)}`
        const changed = weeksOf(scenario.plan).filter(
          (week) =>
            JSON.stringify(week) !== JSON.stringify(byStart.get(week.startsOn))
        )
        const tradeOffs = scenario.plan.tradeOffs.filter(
          (each) =>
            !plan.tradeOffs.some(
              (other) => JSON.stringify(other) === JSON.stringify(each)
            )
        )
        return [
          title,
          ...(changed.length === 0
            ? ['  changes nothing']
            : changed.map((week) =>
                weekText(byStart.get(week.startsOn), week)
              )),
          ...(tradeOffs.length === 0
            ? []
            : [`  trade-offs${reasonsText(tradeOffs)}`]),
        ].join('\n')
      })
    })
    .join('\n\n')
    .concat('\n')
