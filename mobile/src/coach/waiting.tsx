import { desc, gte } from 'drizzle-orm'
import { router } from 'expo-router'
import { View } from 'react-native'

import { describeActivity } from '@/activities/describe'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { useToday } from '@/format/today'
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

interface WaitingItem {
  readonly key: string
  readonly title: string
  readonly detail: string
  readonly open: () => void
}

/** What waits for the Athlete: Proposals and new Thresholds to answer, and Activities that matched nothing. */
const useWaitingItems = (): WaitingItem[] => {
  const today = useToday()
  const proposals = useProposalViews().filter(({ answer }) => answer === null)
  const thresholds = useThresholdProposalViews().filter(
    ({ answer }) => answer === null
  )
  const unmatched = useLiveQuery(readUnmatched, TABLES)
  return [
    ...proposals.map((proposal) => ({
      key: proposal.id,
      title: 'A change to your plan',
      detail: proposal.gist ?? 'See what changes and why',
      open: () => router.push(`/proposal/${proposal.id}?from=Coach`),
    })),
    ...thresholds.map((proposal) => ({
      key: proposal.id,
      title: proposal.title,
      detail: `${proposal.was} → ${proposal.now}`,
      open: () => router.push(`/threshold-proposal/${proposal.id}`),
    })),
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
  const items = useWaitingItems()
  if (items.length === 0) return null
  return (
    <View testID="coach-waiting" className="gap-1">
      <Text variant="heading">Waiting for you</Text>
      <View>
        {items.map((item, at) => (
          <ListRow
            key={item.key}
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
