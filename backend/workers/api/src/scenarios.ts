import { Scenario } from '@repo/contracts'

import type {
  GoalEventOutlook,
  ScenarioExplored,
  ScenarioRefused,
} from '@/domain/contexts/planning'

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
          weeks: explored.weeks,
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
