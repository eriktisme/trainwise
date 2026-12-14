import { Scenario, WEEK_REASONS_FOR_PHONE } from '@repo/contracts'

import type {
  GoalEventOutlook,
  ScenarioExplored,
  ScenarioRefused,
} from '@/domain/contexts/planning'

const WEEK_REASONS: ReadonlySet<string> = new Set(WEEK_REASONS_FOR_PHONE)

const outlookOf = ({ condition, forecast }: GoalEventOutlook) => ({
  condition,
  confidence: forecast.confidence,
  onTheDay: forecast.kind === 'range' ? forecast.onTheDay : null,
  targets: forecast.kind === 'range' ? forecast.targets : [],
  gaps: forecast.gaps,
})

/** An explored Scenario as the phone reads it; the changes a Proposal of it would make stay on the server. */
export const scenarioForPhone = (
  explored: ScenarioExplored | ScenarioRefused
): Scenario =>
  Scenario.parse(
    explored.status === 'refused'
      ? {
          status: 'refused',
          reason: explored.reason,
          breaks: explored.violations,
        }
      : {
          status: 'explored',
          // Only the Week reasons the phone words, as a Version's; the rest stay on the server.
          weeks: explored.weeks.map((week) => ({
            ...week,
            reasons: week.reasons.filter(({ code }) => WEEK_REASONS.has(code)),
          })),
          goalEvents: explored.goalEvents.map(
            ({ goalEventId, before, after }) => ({
              goalEventId,
              before: outlookOf(before),
              after: outlookOf(after),
            })
          ),
          tradeOffs: explored.tradeOffs,
          proposal:
            explored.proposal.status === 'possible'
              ? explored.proposal
              : {
                  status: 'not possible',
                  reason: explored.proposal.reason,
                  breaks: explored.proposal.violations,
                },
        }
  )
