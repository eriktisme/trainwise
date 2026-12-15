import {
  type GoalEvent,
  planScenario,
  planSeason,
  type SeasonPlan,
} from '@/domain/engine'

import { render, SEASONS } from './forecasts'
import { SCENARIOS } from './scenarios'

/*
 * Two Goal Events close together, each forecast as planned and with the
 * other Priority for each, as the Athlete's Scenario asks it: the trade-offs
 * the plan makes, and how each Goal Event's Forecast moves with them. The
 * two-event Athlete's frozen season stands in for every one, four weeks
 * before the marathon, since its Activities reach that far.
 */
const CLOSE = [
  'two-a-events',
  'a-events-a-week-apart',
  'a-then-b',
  'b-before-a',
]
const TODAY = '2027-03-29'
const DAY_MS = 86_400_000

const daysBefore = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS)
    .toISOString()
    .slice(0, 10)

const section = (
  title: string,
  plan: SeasonPlan,
  goalEvents: readonly GoalEvent[]
): string[] => {
  const season = SEASONS['two-event']
  if (season === undefined) return []
  const activities = season.activities.filter(({ on }) => on <= TODAY)
  return [
    `  ${title}`,
    ...plan.tradeOffs.map(
      ({ code, params }) =>
        `    trade-off ${[code, ...Object.entries(params).map(([key, value]) => `${key}=${value}`)].join(' ')}`
    ),
    ...goalEvents.flatMap((goalEvent) =>
      render({
        today: TODAY,
        goalEvent,
        thresholds: season.thresholds,
        activities,
        plan,
        planFollowed: season.planFollowed,
      }).map((line) => `  ${line}`)
    ),
  ]
}

/** Each close pair's Forecasts as planned and under each other Priority, as text, for the golden file. */
export const renderCloseGoalEvents = (): string => {
  const season = SEASONS['two-event']
  if (season === undefined) return ''
  return (
    CLOSE.flatMap((key) => {
      const scenario = SCENARIOS[key]
      if (scenario === undefined) return []
      const input = {
        ...scenario,
        startsOn: TODAY,
        thresholds: season.thresholds,
        recentActivities: season.activities
          .filter(({ on }) => on >= daysBefore(TODAY, 35) && on < TODAY)
          .map(({ on, sport, trainingLoad }) => ({ on, sport, trainingLoad })),
      }
      const plan = planSeason(input)
      return [
        [
          key,
          ...section('as planned', plan, input.goalEvents),
          ...input.goalEvents.flatMap((event) => {
            const priority = event.priority === 'A' ? 'B' : 'A'
            const what = planScenario(
              input,
              { kind: 'goal-event-priority', goalEventId: event.id, priority },
              plan,
              TODAY
            )
            return 'refused' in what
              ? [`  ${event.name} as ${priority}: refused ${what.refused.code}`]
              : section(
                  `${event.name} as ${priority}`,
                  what.plan,
                  what.input.goalEvents
                )
          }),
        ].join('\n'),
      ]
    }).join('\n\n') + '\n'
  )
}
