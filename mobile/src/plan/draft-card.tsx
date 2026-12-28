import { router } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { formatDayOfYear } from '@/format/format'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { needsAccess } from '@/subscription/draft-to-accept'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import { approveDraft, declineDraft } from './approve'
import { whatChanged } from './changes'
import { dateOf } from './days'
import { draftedFrom } from './not-planned'
import {
  DRAFT_WAITS,
  type PlanRow,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from './rows'
import { tradeOffLines } from './trade-offs'

/** The Draft's card as the phone holds it, answered in place: on the Plan tab, and in Waiting for you. */
export function DraftToAnswer({
  cannotAccept,
  current,
  draft,
}: {
  readonly cannotAccept?: string
  readonly current: PlanRow | undefined
  /** As approving would make it, from `usePlans`. */
  readonly draft: PlanRow
}) {
  const db = useDatabase()
  const today = useToday()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const { own } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  return (
    <DraftCard
      cannotAccept={cannotAccept}
      current={current}
      draft={draft}
      onApprove={() =>
        needsAccess(db, new Date())
          ? router.push(`/subscribe?accept=${draft.id}`)
          : approveDraft(db, draft.id)
      }
      onDecline={() => declineDraft(db, draft.id)}
      own={own}
      today={today}
      tradeOffs={tradeOffLines(draft.tradeOffs, {
        goalEvents: events,
        timeOff,
        today,
        phases: draft.phases,
      })}
    />
  )
}

/**
 * The Draft waiting for approval: what it changes from the current Season
 * Plan, what it gives up and why, the way to its review, Accept, which is
 * the one next step, and Decline, which keeps the plan as it is.
 */
export function DraftCard({
  cannotAccept,
  current,
  draft,
  onApprove,
  onDecline,
  own,
  today,
  tradeOffs,
}: {
  /** Why Accept is left out, as `draftCannotAccept` says, or undefined to offer it. */
  readonly cannotAccept?: string
  readonly current: PlanRow | undefined
  readonly draft: PlanRow
  readonly onApprove: () => unknown
  readonly onDecline: () => unknown
  /** The Workouts of the current plan whose exercises the Athlete changed, by ID. */
  readonly own?: ReadonlySet<string>
  readonly today: string
  /** What the Draft gave up and why, in words. */
  readonly tradeOffs: readonly string[]
}) {
  const drafted = formatDayOfYear(draft.draftedAt, dateOf(today))
  const changes =
    current === undefined ? [] : whatChanged(current, draft, today, own)
  return (
    <View
      testID="plan-draft"
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <View className="gap-1">
        <Text variant="heading">
          {current === undefined
            ? 'Your first season plan'
            : 'A new draft of your plan'}
        </Text>
        <Text variant="caption" tone="foreground">
          {current === undefined
            ? `Drafted ${drafted}. Look through it, then accept it to start.`
            : `${draftedFrom(draft.draftedAt, draft.changes, today)} Your plan stays as it is until you accept this.`}
        </Text>
      </View>
      {changes.length === 0 ? null : (
        <View
          accessible
          accessibilityLabel={`What changes. ${changes.join(' ')}`}
          className="gap-1"
        >
          {changes.map((line) => (
            <View key={line} className="flex-row gap-2">
              <Text accessibilityElementsHidden>•</Text>
              <Text className="flex-1">{line}</Text>
            </View>
          ))}
        </View>
      )}
      {tradeOffs.length === 0 ? null : (
        <View
          testID="draft-trade-offs"
          accessible
          accessibilityLabel={`What it gives up. ${tradeOffs.join(' ')}`}
          className="gap-1"
        >
          <Text variant="label">What it gives up</Text>
          {tradeOffs.map((line) => (
            <View key={line} className="flex-row gap-2">
              <Text accessibilityElementsHidden>•</Text>
              <Text className="flex-1">{line}</Text>
            </View>
          ))}
        </View>
      )}
      {current === undefined ? null : (
        <Button
          testID="see-draft-changes"
          variant="plain"
          label="See what changes"
          onPress={() => router.push('/draft')}
        />
      )}
      {cannotAccept === undefined ? (
        <Button
          testID="approve-draft"
          label={
            current === undefined ? 'Accept this plan' : 'Accept the draft'
          }
          onPress={onApprove}
        />
      ) : (
        <Text testID="draft-cannot-accept" variant="caption" tone="foreground">
          {cannotAccept}
        </Text>
      )}
      {/* A first plan has nothing to keep instead. */}
      {current === undefined ? null : (
        <Button
          testID="decline-draft"
          // Once it can never be accepted, Decline is the one next step.
          variant={
            cannotAccept === undefined || cannotAccept === DRAFT_WAITS
              ? 'outline'
              : 'filled'
          }
          label="Decline"
          onPress={onDecline}
        />
      )}
    </View>
  )
}
