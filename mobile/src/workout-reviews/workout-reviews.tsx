import { type Href, router } from 'expo-router'
import {
  AccessibilityInfo,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { useRef } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { CoachCardView } from '@/coach/cards/coach-card'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { Stats } from '@/insights/insight-sheet'
import { saveChange } from '@/outbox/send'
import { useProposalViews } from '@/plan/proposal-card'
import type { ProposalView } from '@/plan/proposal-view'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { ListRow } from '@/ui/list-row'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { readReviewInputs, WORKOUT_REVIEW_TABLES } from './rows'
import {
  type ActivityReview,
  activityReview,
  type ReviewedActivity,
  type WorkoutReviewView,
  workoutReviewViews,
} from './view'

/** Every Workout Review the Coach wrote of an Activity on the phone, newest first. */
export const useWorkoutReviews = (): WorkoutReviewView[] => {
  const inputs = useLiveQuery(readReviewInputs, WORKOUT_REVIEW_TABLES)
  const today = useToday()
  return workoutReviewViews({ ...inputs, today })
}

/** The Workout Reviews not yet read or dismissed, which wait in Waiting for you. */
export const useWaitingReviews = (): WorkoutReviewView[] =>
  useWorkoutReviews().filter(({ waiting }) => waiting)

/** What one Activity says about its Workout Review. */
export const useActivityReview = (
  activity: ReviewedActivity
): ActivityReview | undefined => {
  const { turns, states, workoutOf } = useLiveQuery(
    readReviewInputs,
    WORKOUT_REVIEW_TABLES
  )
  return activityReview(activity, turns, states, workoutOf, useToday())
}

export const openWorkoutReview = (activityId: string) =>
  router.push(`/workout-review/${activityId}`)

/** Takes a Workout Review out of what waits, on every phone; it stays on its Activity. */
export const dismissWorkoutReview = (db: Database, activityId: string) => {
  saveChange(db, { name: 'dismissWorkoutReview', payload: { activityId } })
  AccessibilityInfo.announceForAccessibility(
    'Dismissed. It stays on the Activity.'
  )
}

const close = () => {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

// Closes the sheet first, so the screen it opens is not stacked under it.
const closeThen = (route: Href) => {
  close()
  router.push(route)
}

/** The Workout Reviews waiting for the Athlete, as cards in Waiting for you. */
export function WaitingReviews() {
  const db = useDatabase()
  const reviews = useWaitingReviews()
  if (reviews.length === 0) return null
  return (
    <View className="gap-3">
      {reviews.map((review) => (
        <WorkoutReviewCard
          key={review.activityId}
          review={review}
          onRead={() => openWorkoutReview(review.activityId)}
          onDismiss={() => dismissWorkoutReview(db, review.activityId)}
        />
      ))}
    </View>
  )
}

function Eyebrow({ workout }: { readonly workout: string }) {
  return (
    <View className="flex-row items-start gap-1.5">
      <Icon
        name="coach"
        size={16}
        line="caption"
        colorClassName="accent-muted"
      />
      <Text variant="caption" className="flex-1">
        {`Workout Review · ${workout}`}
      </Text>
    </View>
  )
}

/** One Workout Review waiting: the Workout, the Coach's first sentence, and Read it or Dismiss. */
export function WorkoutReviewCard({
  review,
  onRead,
  onDismiss,
}: {
  readonly review: WorkoutReviewView
  readonly onRead: () => void
  readonly onDismiss: () => void
}) {
  return (
    <View
      testID="workout-review-card"
      className="gap-3 rounded-2xl border border-border p-4"
    >
      <Eyebrow workout={review.workout} />
      <Text className="font-semibold">{review.headline}</Text>
      <Stacking>
        {(stacked) => (
          <View className={stacked ? 'gap-2' : 'flex-row items-center gap-4'}>
            <Button
              testID="read-workout-review"
              variant="outline"
              label="Read it"
              onPress={onRead}
            />
            <Button
              testID="dismiss-workout-review"
              variant="plain"
              label="Dismiss"
              hint="Takes it out of what waits on every phone of yours; it stays on the Activity"
              onPress={onDismiss}
            />
          </View>
        )}
      </Stacking>
    </View>
  )
}

/** The Workout Review on its Activity, under the numbers: a row that opens it, or why the Coach wrote none. */
export function ActivityReviewRow({
  activity,
}: {
  readonly activity: ReviewedActivity
}) {
  const shown = useActivityReview(activity)
  if (shown === undefined) return null
  if (shown.kind === 'over cap')
    return (
      <Text testID="workout-review-over-cap" variant="caption">
        The Coach wrote no Workout Review of this one, to keep what is left of
        this month’s limit for your own questions.
      </Text>
    )
  return (
    <View className="rounded-2xl border border-border px-4">
      <ListRow
        testID="activity-workout-review"
        title="Workout Review"
        detail={shown.review.headline}
        hint="Opens what the Coach wrote about this Workout"
        onPress={() => openWorkoutReview(activity.id)}
        last
      />
    </View>
  )
}

/**
 * One Workout Review in a sheet, from Waiting for you, its Activity or a
 * Notification. Showing it counts as read on every phone, so it stops
 * waiting however the Athlete came to it.
 */
export function WorkoutReviewSheet({
  activityId,
}: {
  readonly activityId: string
}) {
  const db = useDatabase()
  // The ref callback runs again on each render before the read arrives, so it saves the read once.
  const read = useRef(false)
  const review = useWorkoutReviews().find(
    (each) => each.activityId === activityId
  )
  const proposal = useProposalViews().find(
    ({ id, answer }) =>
      answer === null && review?.proposalIds.includes(id) === true
  )
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()

  if (review === undefined)
    return (
      <View
        testID="workout-review-gone"
        className="gap-4 bg-sheet px-4 pt-6 pb-4"
      >
        <Text variant="heading">This review is not on this phone</Text>
        <Text>
          Its Activity may have been removed in Intervals.icu, or it has not
          arrived yet. Pull down on Home to bring in what is new.
        </Text>
        <Button label="Done" onPress={close} />
      </View>
    )

  const markRead = (node: unknown) => {
    if (node === null || !review.waiting || read.current) return
    read.current = true
    saveChange(db, { name: 'readWorkoutReview', payload: { activityId } })
  }
  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls.
    <ScrollView
      ref={markRead}
      testID="workout-review-sheet"
      style={{ maxHeight: height - top }}
      contentContainerClassName="gap-4 bg-sheet px-4 pt-6 pb-4"
    >
      <WorkoutReviewDetail
        review={review}
        proposal={proposal}
        onReview={(id) =>
          closeThen(
            `/proposal/${id}?from=${encodeURIComponent('Workout Review')}`
          )
        }
        onAsk={() => closeThen(`/conversation/${review.conversationId}`)}
        onOpen={closeThen}
      />
    </ScrollView>
  )
}

/** One Workout Review's words, numbers and next steps, as its sheet and the gallery show them, in a parent that spaces them. */
export function WorkoutReviewDetail({
  review,
  proposal,
  onReview,
  onAsk,
  onOpen,
}: {
  readonly review: WorkoutReviewView
  /** The change the Coach drafted with it, while it still waits. */
  readonly proposal: ProposalView | undefined
  readonly onReview: (proposalId: string) => void
  readonly onAsk: () => void
  /** Opens the screen the Workout card stands for. */
  readonly onOpen: (route: Href) => void
}) {
  const today = useToday()
  return (
    <>
      <Eyebrow workout={review.workout} />
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          {review.headline}
        </Text>
        {review.rest === '' ? null : <Text>{review.rest}</Text>}
      </View>
      {review.card !== undefined ? (
        <CoachCardView
          card={review.card}
          today={dayOf(today)}
          workoutTitle={review.title}
          onOpen={onOpen}
        />
      ) : review.stats.length === 0 ? null : (
        <Stats stats={review.stats} />
      )}
      {review.added === undefined ? null : (
        <View testID="workout-review-added" className="gap-0.5">
          <Text variant="label">After you rated how hard it felt</Text>
          <Text>{review.added}</Text>
        </View>
      )}
      {proposal === undefined ? (
        <Button
          testID="workout-review-ask"
          label="Ask the Coach about it"
          onPress={onAsk}
        />
      ) : (
        <View
          testID="workout-review-proposal"
          className="gap-3 rounded-2xl bg-sheet-raised p-4"
        >
          <View className="gap-1">
            <Text variant="label">The Coach drafted a change</Text>
            <Text variant="caption" tone="foreground">
              {proposal.gist === undefined
                ? `${proposal.count}. Nothing changes until you accept it.`
                : `${proposal.gist} Nothing changes until you accept it.`}
            </Text>
          </View>
          <View className="gap-2">
            <Button
              testID="workout-review-open-proposal"
              label="Review the change"
              onPress={() => onReview(proposal.id)}
            />
            <Button
              testID="workout-review-ask"
              variant="outline"
              label="Ask the Coach about it"
              onPress={onAsk}
            />
          </View>
        </View>
      )}
    </>
  )
}
