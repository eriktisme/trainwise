import {
  ExploreScenario,
  Scenario,
  WEEK_REASONS_FOR_PHONE,
} from '@repo/contracts'
import type { Context } from 'hono'

import { whyNoAccess } from '@/domain/contexts/athletes'
import { launchSettingsOf } from '@/domain/platform/launch'
import {
  exploreScenario,
  type GoalEventOutlook,
  type ScenarioExplored,
  type ScenarioRefused,
} from '@/domain/contexts/planning'

import { asSignedInAthlete, type V1 } from './requests'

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

/*
 * Explores a what-if on a copy of the signed-in Athlete's Season Plan and
 * compares it with the plan as it is. It only reads, so the Season Plan and
 * the watch stay as they were; `proposeScenario` makes one a Proposal.
 */
export const answerScenario = async (c: Context<V1>) => {
  const body = ExploreScenario.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid scenario' }, 400)
  const explored = await asSignedInAthlete(
    c,
    async (athlete) =>
      (await whyNoAccess(athlete, launchSettingsOf(c.env))) ??
      exploreScenario(athlete, body.data.change)
  )
  if (typeof explored === 'string') return c.json({ error: explored }, 402)
  return c.json(scenarioForPhone(explored))
}
