import { desc, gte } from 'drizzle-orm'
import { router } from 'expo-router'
import { View } from 'react-native'

import { describeActivity } from '@/activities/describe'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { useToday } from '@/format/today'
import {
  openInsight,
  useRidingInsights,
  useStandingInsights,
} from '@/insights/insights'
import type { InsightView } from '@/insights/view'
import { useProposalViews } from '@/plan/proposal-card'
import { useThresholdProposalViews } from '@/thresholds/proposal-card'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

// An Activity left unexplained longer than this has stopped waiting for an answer.
const UNMATCHED_DAYS = 14

const readUnmatched = (db: Database) =>
  db
    .select()
    .from(activities)
    .where(
      gte(
        activities.startedAt,
        new Date(Date.now() - UNMATCHED_DAYS * 86_400_000)
      )
    )
    .orderBy(desc(activities.startedAt))
    .all()
    .filter(({ match }) => match?.status === 'unmatched')

const TABLES = [activities]

export interface WaitingItem {
  readonly key: string
  readonly title: string
  readonly detail: string
  readonly open: () => void
  readonly testID?: string
}

/** A standing Insight as a row of what waits. */
export const insightItem = (
  insight: InsightView,
  open: (id: string) => void
): WaitingItem => ({
  key: insight.id,
  title: insight.title,
  detail: `Noticed · ${insight.short}`,
  open: () => open(insight.id),
  testID: 'insight-row',
})

/** What waits for the Athlete: Proposals and new Thresholds to answer, what TrainWise noticed, and Activities that matched nothing. */
const useWaitingItems = (): WaitingItem[] => {
  const today = useToday()
  const proposals = useProposalViews().filter(({ answer }) => answer === null)
  const thresholds = useThresholdProposalViews().filter(
    ({ answer }) => answer === null
  )
  const unmatched = useLiveQuery(readUnmatched, TABLES)
  const riding = useRidingInsights()
  const standing = useStandingInsights()
  // An Insight a Proposal answers says why first, as it does on the card.
  const noticed = (id: string) => {
    const insight = riding.get(id)
    return insight === undefined ? undefined : `Noticed · ${insight.title}`
  }
  return [
    ...proposals.map((proposal) => ({
      key: proposal.id,
      title: 'A change to your plan',
      detail:
        noticed(proposal.id) ?? proposal.gist ?? 'See what changes and why',
      open: () => router.push(`/proposal/${proposal.id}?from=Coach`),
    })),
    ...thresholds.map((proposal) => ({
      key: proposal.id,
      title: proposal.title,
      detail: noticed(proposal.id) ?? `${proposal.was} → ${proposal.now}`,
      open: () => router.push(`/threshold-proposal/${proposal.id}`),
    })),
    ...standing.map((insight) => insightItem(insight, openInsight)),
    ...unmatched.map((activity) => ({
      key: activity.id,
      title: `What was ${activity.name}?`,
      detail: `${describeActivity(activity, today)} · not in your plan`,
      open: () => router.push(`/activity/${activity.id}`),
    })),
  ]
}

/** The Coach tab's first section, left out when nothing waits. */
export function WaitingForYou() {
  return <WaitingList items={useWaitingItems()} />
}

/** The list itself, for the items given. */
export function WaitingList({
  items,
}: {
  readonly items: readonly WaitingItem[]
}) {
  if (items.length === 0) return null
  return (
    <View testID="coach-waiting" className="gap-1">
      <Text variant="heading">Waiting for you</Text>
      <View>
        {items.map((item, at) => (
          <ListRow
            key={item.key}
            testID={item.testID}
            title={item.title}
            detail={item.detail}
            onPress={item.open}
            last={at === items.length - 1}
          />
        ))}
      </View>
    </View>
  )
}
