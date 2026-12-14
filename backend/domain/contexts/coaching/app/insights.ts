import { type Day, type InsightInput, noticeInsights } from '@/domain/engine'

import {
  GRACE_DAYS,
  type Insight,
  type InsightChange,
  insightChanges,
  suggestionFor,
  type Waiting,
} from '../domain/insight'

export interface InsightStore {
  /** The open Insights, and those passed on or after `since`. */
  readonly keptSince: (since: Day) => Promise<Insight[]>
  /** Makes each change; raising one already raised changes nothing. */
  readonly apply: (changes: readonly InsightChange[]) => Promise<void>
}

export interface InsightPorts {
  readonly insights: InsightStore
  readonly today: () => Promise<Day>
  /** What the Training Engine reads, as it stands on `today`. */
  readonly inputFor: (today: Day) => Promise<InsightInput>
  readonly waiting: () => Promise<Waiting>
  readonly idOf: Parameters<typeof insightChanges>[4]
}

const DAY_MS = 86_400_000

/**
 * Asks the Training Engine what it notices today and keeps each Insight
 * raised once: a new one is raised, one no longer noticed passes, and one
 * back within GRACE_DAYS of passing is reopened under its own ID. Answers
 * the changes made.
 */
export const noticeInsightsToday = async (
  ports: InsightPorts
): Promise<InsightChange[]> => {
  const today = await ports.today()
  const waiting = await ports.waiting()
  const noticed = noticeInsights(await ports.inputFor(today)).map((each) => ({
    ...each,
    suggests: suggestionFor(each, waiting),
  }))
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - GRACE_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10)
  const changes = insightChanges(
    today,
    noticed,
    await ports.insights.keptSince(since),
    new Set(
      [...waiting.proposals, ...waiting.thresholdProposals].map(({ id }) => id)
    ),
    ports.idOf
  )
  if (changes.length > 0) await ports.insights.apply(changes)
  return changes
}
