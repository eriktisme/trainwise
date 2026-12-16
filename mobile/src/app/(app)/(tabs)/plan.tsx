import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useAvailability } from '@/availability/availability-form'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import {
  activities,
  goalEvents,
  outbox,
  updateState,
  workoutDeliveries,
} from '@/db/schema'
import { formatDayOfYear } from '@/format/format'
import { readGoalEvents } from '@/goal-events/rows'
import { ChangesNotice } from '@/outbox/changes-notice'
import { newId, saveChange } from '@/outbox/send'
import { dateOf } from '@/plan/days'
import { approveDraft } from '@/plan/approve'
import { DraftCard } from '@/plan/draft-card'
import { approving } from '@/plan/kept-days'
import { Proposals } from '@/plan/proposal-card'
import { ThresholdProposals } from '@/thresholds/proposal-card'
import { tradeOffLines } from '@/plan/trade-offs'
import {
  ACCEPTED_PROPOSAL_TABLES,
  draftCannotAccept,
  DRAFTING_TABLES,
  isDrafting,
  MISSED_TABLES,
  type PlanRow,
  readMissed,
  readSeasonPlans,
  readSentApprovals,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { SeasonView } from '@/plan/season-view'
import {
  doneSeconds,
  seasonPlace,
  seasonSpanOf,
  weekOfToday,
  weeksOf,
  type WeekTrack,
} from '@/plan/week'
import { canSend, watchRows, watchSummary } from '@/plan/watch'
import { useIntervals } from '@/providers/intervals'
import { WeekView } from '@/plan/week-view'
import { weekReasonLines, whyNothingPlanned } from '@/plan/workout-reasons'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

const VIEWS = ['Season', 'Week'] as const
type PlanView = (typeof VIEWS)[number]

const readUpdate = (db: Database) => db.select().from(updateState).get()
const readActivities = (db: Database) =>
  db
    .select({
      id: activities.id,
      sport: activities.sport,
      name: activities.name,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      workoutId: activities.workoutId,
      match: activities.match,
    })
    .from(activities)
    .all()
// The Workouts an Activity on the phone counts as.
const doneOf = (trained: readonly { readonly workoutId: string | null }[]) =>
  new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
const readDeliveries = (db: Database) =>
  db.select().from(workoutDeliveries).all()

const UPDATE_TABLES = [updateState]
const GOAL_EVENT_TABLES = [goalEvents]
const ACTIVITY_TABLES = [activities]
const DELIVERY_TABLES = [workoutDeliveries]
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
  // A Phase's screen opens a Week here; `at` starts the screen afresh each time, so a second tap opens it again.
  const { week, at } = useLocalSearchParams<{ week?: string; at?: string }>()
  return <PlanScreen key={`${week ?? ''}-${at ?? ''}`} week={week} />
}

function PlanScreen({ week: asked }: { readonly week: string | undefined }) {
  const db = useDatabase()
  const today = useToday()
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const { current } = plans
  const drafting = useLiveQuery(isDrafting, DRAFTING_TABLES)
  const sent = useLiveQuery(readSentApprovals, OUTBOX_TABLES)
  const cannotAccept = useLiveQuery(draftCannotAccept, ACCEPTED_PROPOSAL_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const trained = useLiveQuery(readActivities, ACTIVITY_TABLES)
  // As approving makes it, so the card shows only what approving changes.
  const draft =
    plans.draft && approving(plans.draft, current, today, doneOf(trained))
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const deliveries = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const { state: intervals } = useIntervals()
  const availability = useAvailability()
  const [view, chooseView] = useActionState(
    choose<PlanView>,
    asked === undefined ? 'Season' : 'Week'
  )
  // The Monday of the Week shown, or null for the Week today is in.
  const [monday, showWeek] = useActionState(
    choose<string | null>,
    asked ?? null
  )
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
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
      refresh={{
        onRefresh: () => startTransition(refresh),
        refreshing,
      }}
    >
      <View className="-mt-3 gap-1">
        <LastUpdatedLine />
        <ChangesNotice />
      </View>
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
              today={today}
              tradeOffs={tradeOffLines(draft.tradeOffs, {
                goalEvents: events,
                timeOff,
                today,
              })}
            />
          )}
          <Proposals from="Plan" />
          <ThresholdProposals from="Plan" />
          {view === 'Season' ? (
            <SeasonView
              phases={shown.phases}
              goalEvents={facts}
              timeOff={timeOff}
              today={today}
            />
          ) : (
            <Week
              plan={shown}
              monday={monday}
              onShow={(next) => startTransition(() => showWeek(next))}
              goalEvents={facts}
              trained={trained}
              timeOff={timeOff}
              missed={missed}
              watch={
                shown === current
                  ? watchSummary(
                      watchRows(shown.phases, deliveries, facts, {
                        today,
                        done: doneOf(trained),
                        connected: canSend(intervals.status),
                      })
                    )
                  : undefined
              }
              availability={availability}
              today={today}
            />
          )}
        </>
      )}
    </Screen>
  )
}

function Week({
  plan,
  monday,
  onShow,
  goalEvents: facts,
  trained,
  timeOff,
  missed,
  watch,
  availability,
  today,
}: {
  readonly plan: PlanRow
  readonly monday: string | null
  readonly onShow: (monday: string | null) => void
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    readonly priority: string
  }[]
  readonly trained: ReturnType<typeof readActivities>
  readonly timeOff: ReturnType<typeof readTimeOff>
  readonly missed: WeekTrack['missed']
  readonly watch: string | undefined
  readonly availability: ReturnType<typeof useAvailability>
  readonly today: string
}) {
  const weeks = weeksOf(plan.phases, plan.exerciseLists)
  const season = seasonSpanOf(plan)
  const now = weekOfToday(weeks, today)
  const found =
    monday === null ? -1 : weeks.findIndex((week) => week.startsOn === monday)
  const at = found === -1 ? now : found
  const week = weeks[at]
  if (week === undefined)
    return (
      <EmptyState
        title="No weeks in this plan"
        message="This plan has no training to show yet."
      />
    )
  const done = doneOf(trained)
  const why = whyNothingPlanned(week, season, plan.reasons ?? [], timeOff)
  return (
    <WeekView
      versionId={plan.id}
      why={why}
      // The reason that says why the Week is empty shows once, as its why.
      notes={weekReasonLines(week, plan.reasons ?? []).filter(
        (line) => line !== why
      )}
      week={week}
      isFirst={at === 0}
      isLast={at === weeks.length - 1}
      isThisWeek={at === now}
      season={season}
      onStep={(step) =>
        onShow(
          step === 'today'
            ? null
            : (weeks[at + (step === 'next' ? 1 : -1)]?.startsOn ??
                week.startsOn)
        )
      }
      goalEvents={facts}
      done={doneSeconds(trained, week, season)}
      track={{ done, missed, activities: trained }}
      watch={watch}
      availability={availability}
      today={today}
    />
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
