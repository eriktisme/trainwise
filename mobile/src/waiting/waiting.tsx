import { desc, gte } from 'drizzle-orm'
import { router } from 'expo-router'
import { View } from 'react-native'

import { describeActivity } from '@/activities/describe'
import { newestWaiting } from '@/activities/question'
import { HomeQuestion } from '@/activities/question-card'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { useToday } from '@/format/today'
import { openInsight, useStandingInsights, useWins } from '@/insights/insights'
import type { InsightView } from '@/insights/view'
import { WinBanner } from '@/insights/win-banner'
import { dayOf } from '@/plan/days'
import { DraftToAnswer } from '@/plan/draft-card'
import { Proposals, useProposalViews } from '@/plan/proposal-card'
import { readWaitingDraft, WAITING_DRAFT_TABLES } from '@/plan/rows'
import { usePlans } from '@/plan/use-plans'
import {
  ThresholdProposals,
  useThresholdProposalViews,
  useThresholdReminders,
} from '@/thresholds/proposal-card'
import { ListRow } from '@/ui/list-row'
import { EmptyState } from '@/ui/states'
import {
  HomeWeeklyReview,
  useWeeklyReview,
} from '@/weekly-review/weekly-review'
import {
  useWaitingReviews,
  WaitingReviews,
} from '@/workout-reviews/workout-reviews'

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

// All the Activities, newest first, for the question one of them may wait on.
const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

/** The rows of what waits that have no card of their own: what TrainWise noticed, and Activities that matched nothing. */
const useWaitingRows = (): WaitingItem[] => {
  const today = useToday()
  const unmatched = useLiveQuery(readUnmatched, TABLES)
  const standing = useStandingInsights()
  return [
    ...standing.map((insight) => insightItem(insight, openInsight)),
    ...unmatched.map((activity) => ({
      key: activity.id,
      title: `What was ${activity.name}?`,
      detail: `${describeActivity(activity, today)} · not in your plan`,
      open: () => router.push(`/activity/${activity.id}`),
    })),
  ]
}

/** How many things wait for the Athlete, for the bell's badge: each one Waiting for you shows. */
export const useWaitingCount = (): number => {
  const today = useToday()
  const rows = useWaitingRows()
  const wins = useWins()
  const review = useWeeklyReview()
  const proposals = useProposalViews().filter(({ answer }) => answer === null)
  const thresholds = useThresholdProposalViews().filter(
    ({ answer }) => answer === null
  )
  const reminders = useThresholdReminders()
  const reviews = useWaitingReviews()
  const draft = useLiveQuery(readWaitingDraft, WAITING_DRAFT_TABLES)
  const question = newestWaiting(
    useLiveQuery(readActivities, TABLES),
    dayOf(today)
  )
  return (
    rows.length +
    wins.length +
    (review?.onHome === true ? 1 : 0) +
    (draft === undefined ? 0 : 1) +
    proposals.length +
    thresholds.length +
    reminders.length +
    reviews.length +
    (question === undefined ? 0 : 1)
  )
}

/**
 * Everything waiting for the Athlete, which the bell in every tab's bar
 * opens: what to answer first, then what to read. Each card answers in
 * place, as it did on Home.
 */
export function WaitingForYou() {
  const today = useToday()
  const rows = useWaitingRows()
  const all = useLiveQuery(readActivities, TABLES)
  const count = useWaitingCount()
  // Kept while a card folds to its answer, so what was said shows as the list empties.
  return (
    <>
      {count === 0 ? (
        <EmptyState
          title="Nothing waits for you"
          message="When TrainWise proposes a change, drafts your plan again, asks about an Activity or notices something, it shows up here."
        />
      ) : null}
      <WaitingDraft />
      <Proposals from="Waiting for you" />
      <ThresholdProposals from="Waiting for you" />
      <HomeQuestion activities={all} today={today} />
      <WinBanner />
      <WaitingReviews />
      <HomeWeeklyReview />
      <WaitingList items={rows} />
    </>
  )
}

/** A new Draft of the Season Plan, answered in place as on the Plan tab, while it can be accepted. */
function WaitingDraft() {
  const waiting = useLiveQuery(readWaitingDraft, WAITING_DRAFT_TABLES)
  const { current, draft } = usePlans()
  if (waiting === undefined || draft === undefined) return null
  return <DraftToAnswer current={current} draft={draft} />
}

/** The list itself, for the items given. */
export function WaitingList({
  items,
}: {
  readonly items: readonly WaitingItem[]
}) {
  if (items.length === 0) return null
  return (
    <View testID="waiting-rows">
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
  )
}
