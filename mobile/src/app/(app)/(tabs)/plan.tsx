import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useAvailability } from '@/availability/availability-form'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents, outbox, updateState } from '@/db/schema'
import { formatDayOfYear } from '@/format/format'
import { NextGoalEvent } from '@/goal-events/next-goal-event'
import { readGoalEvents } from '@/goal-events/rows'
import { ChangesNotice } from '@/outbox/changes-notice'
import { newId, saveChange } from '@/outbox/send'
import { dateOf } from '@/plan/days'
import { approveDraft, declineDraft } from '@/plan/approve'
import { DraftCard } from '@/plan/draft-card'
import {
  NOT_PLANNED_TABLES,
  plannedTimeOff,
  readNotPlanned,
} from '@/plan/not-planned'
import { NotPlannedNote } from '@/plan/not-planned-note'
import { approving } from '@/plan/kept-days'
import { Proposals } from '@/plan/proposal-card'
import { ThresholdProposals } from '@/thresholds/proposal-card'
import { tradeOffLines } from '@/plan/trade-offs'
import {
  ACCEPTED_PROPOSAL_TABLES,
  draftCannotAccept,
  DRAFTING_TABLES,
  isDrafting,
  type PlanRow,
  readSeasonPlans,
  readSentApprovals,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import {
  ACTIVITY_TABLES,
  doneOf,
  PlanWeek,
  readActivities,
} from '@/plan/plan-week'
import { SeasonView } from '@/plan/season-view'
import { seasonPlace, seasonSpanOf } from '@/plan/week'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { pullToUpdate, updateNow } from '@/update/background'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

const VIEWS = ['Season', 'Week'] as const
type PlanView = (typeof VIEWS)[number]

const readUpdate = (db: Database) => db.select().from(updateState).get()

const UPDATE_TABLES = [updateState]
const GOAL_EVENT_TABLES = [goalEvents]
const OUTBOX_TABLES = [outbox]

const choose = <T,>(_: T, next: T): T => next

const statusOf = (
  shown: PlanRow,
  sent: readonly string[],
  today: string
): string => {
  if (!shown.approved) return `Draft · waiting for you to accept it`
  if (shown.approvedAt === null)
    return sent.includes(shown.id)
      ? 'Accepted and sent'
      : 'Accepted on this phone, not sent yet'
  return `Accepted ${formatDayOfYear(shown.approvedAt, dateOf(today))}`
}

export default function Plan() {
  const db = useDatabase()
  const today = useToday()
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const { current } = plans
  const drafting = useLiveQuery(isDrafting, DRAFTING_TABLES)
  const sent = useLiveQuery(readSentApprovals, OUTBOX_TABLES)
  const cannotAccept = useLiveQuery(draftCannotAccept, ACCEPTED_PROPOSAL_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const notPlanned = useLiveQuery(readNotPlanned, NOT_PLANNED_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const trained = useLiveQuery(readActivities, ACTIVITY_TABLES)
  // As approving makes it, so the card shows only what approving changes.
  const draft =
    plans.draft && approving(plans.draft, current, today, doneOf(trained))
  const availability = useAvailability()
  const [view, chooseView] = useActionState(choose<PlanView>, 'Season')
  const [, refresh, refreshing] = useActionState(async () => {
    await pullToUpdate(db)
  }, undefined)

  // Before a first approval the Draft is the plan to look through; after, the review shows a Draft.
  const shown = current ?? draft
  const facts = events.map(({ id, name, priority }) => ({ id, name, priority }))

  // Returned, so the button ignores a second tap until the Update is done.
  const draftPlan = () => {
    saveChange(db, {
      name: 'draftSeasonPlan',
      payload: { id: newId(), startsOn: today },
    })
    // An Update sends first, then brings the Draft the Training Engine made.
    return updateNow(db)
  }

  const approve = (id: string) => approveDraft(db, id)

  return (
    <Screen
      // Each view starts at the top, so a shorter one never clamps the header part-way under the status bar.
      key={view}
      title="Plan"
      leading={<TabMark />}
      action={<TabActions from="Plan" />}
      below={<TabStatus />}
      refresh={{
        onRefresh: () => startTransition(refresh),
        refreshing,
      }}
    >
      <ChangesNotice />
      {/* Only beside a plan in force, which is what leaves them out. */}
      {notPlanned === undefined || current === undefined ? null : (
        <NotPlannedNote
          drafting={drafting}
          notPlanned={notPlanned}
          onDraft={draftPlan}
          today={today}
        />
      )}
      <NextGoalEvent />
      {shown === undefined ? (
        <NoPlan
          drafting={drafting}
          state={screenState(false, update)}
          hasAvailability={availability !== undefined}
          onDraft={draftPlan}
        />
      ) : (
        <>
          <SegmentedControl
            options={VIEWS}
            value={view}
            onChange={(next) => startTransition(() => chooseView(next))}
          />
          <View className="flex-row flex-wrap items-center justify-between gap-x-3">
            <Text testID="plan-status" variant="caption">
              {statusOf(shown, sent, today)}
            </Text>
            {/* A what-if explores the approved plan, so only the Season view of it offers one. */}
            {view === 'Season' && shown === current ? (
              <Button
                testID="explore-what-if"
                variant="plain"
                label="Explore a what-if"
                onPress={() => router.push('/what-if')}
              />
            ) : null}
          </View>
          {draft === undefined &&
          seasonPlace(seasonSpanOf(shown), today) === 'over' ? (
            <SeasonOver
              endsOn={seasonSpanOf(shown).endsOn}
              today={today}
              drafting={drafting}
              onDraft={draftPlan}
            />
          ) : null}
          {draft === undefined ? null : (
            <DraftCard
              cannotAccept={cannotAccept}
              current={current}
              draft={draft}
              onApprove={() => approve(draft.id)}
              onDecline={() => declineDraft(db, draft.id)}
              today={today}
              tradeOffs={tradeOffLines(draft.tradeOffs, {
                goalEvents: events,
                timeOff,
                today,
                phases: draft.phases,
              })}
            />
          )}
          <Proposals from="Plan" />
          <ThresholdProposals from="Plan" />
          {view === 'Season' ? (
            <SeasonView
              phases={shown.phases}
              goalEvents={facts}
              timeOff={
                shown === current
                  ? plannedTimeOff(timeOff, notPlanned)
                  : timeOff
              }
              today={today}
            />
          ) : (
            <PlanWeek
              plan={shown}
              isCurrent={shown === current}
              monday={null}
              today={today}
            />
          )}
        </>
      )}
    </Screen>
  )
}

function SeasonOver({
  endsOn,
  today,
  drafting,
  onDraft,
}: {
  readonly endsOn: string
  readonly today: string
  readonly drafting: boolean
  readonly onDraft: () => unknown
}) {
  return (
    <View
      testID="season-over"
      className="gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <View className="gap-1">
        <Text variant="heading">Your season is over</Text>
        <Text variant="caption" tone="foreground">
          {`It ended on ${formatDayOfYear(dateOf(endsOn), dateOf(today))}. TrainWise drafts your next one from your goal events and when you can train.`}
        </Text>
      </View>
      {drafting ? (
        <LoadingState label="Drafting your next plan" />
      ) : (
        <Button label="Draft my next plan" onPress={onDraft} />
      )}
    </View>
  )
}

function NoPlan({
  drafting,
  state,
  hasAvailability,
  onDraft,
}: {
  readonly drafting: boolean
  readonly state: ReturnType<typeof screenState>
  readonly hasAvailability: boolean
  readonly onDraft: () => unknown
}) {
  const db = useDatabase()
  const retry = () => void updateNow(db)
  if (drafting)
    return (
      <View testID="plan-drafting" className="gap-2">
        <LoadingState label="Drafting your season plan" />
        <Text variant="caption">
          It arrives with the next update, once your phone has signal.
        </Text>
      </View>
    )
  if (state === 'loading')
    return <LoadingState label="Bringing in your season plan" />
  if (state === 'offline')
    return (
      <ErrorState
        title="No signal yet"
        message="TrainWise needs signal once to bring in your season plan. After that it stays on this phone."
        onRetry={retry}
      />
    )
  if (state === 'failed')
    return (
      <ErrorState
        title="Your season plan did not come in"
        message="TrainWise could not reach its server. Trying again usually works."
        onRetry={retry}
      />
    )
  return (
    <View testID="plan-empty">
      <EmptyState
        title="No plan yet"
        message={
          hasAvailability
            ? 'TrainWise drafts your season from your goal events and when you can train. You accept it before anything changes.'
            : 'TrainWise drafts your season from your goal events and when you can train. Start by saying when you can train.'
        }
        action={
          hasAvailability
            ? { label: 'Draft my plan', onPress: onDraft }
            : {
                label: 'Say when you can train',
                onPress: () => router.push('/availability'),
              }
        }
      />
    </View>
  )
}
