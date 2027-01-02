import { router } from 'expo-router'
import { View } from 'react-native'

import { NO_ANSWER_TITLES } from '@/api/no-answer'
import type { NoAnswer } from '@/api/status'
import { useLiveQuery } from '@/db/live-query'
import { useFlag } from '@/flags/use-flag'
import { useToday } from '@/format/today'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { openInsight } from '@/insights/insights'
import { INSIGHT_TABLES, readInsightInputs } from '@/insights/rows'
import { type InsightView, insightView } from '@/insights/view'
import { WinRow } from '@/insights/win-banner'
import { dayOf } from '@/plan/days'
import { ProposalAnswered, useProposalViews } from '@/plan/proposal-card'
import type { ProposalView } from '@/plan/proposal-view'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { Icon } from '@/ui/icon'
import { ListRow } from '@/ui/list-row'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { readWeeklyReview, WEEKLY_REVIEW_TABLES } from './rows'
import {
  type AheadDay,
  offeredOnHome,
  KEPT_SHARE,
  type WeeklyReviewView,
  weeklyReviewView,
} from './view'

/** Everything the Weekly Review shows, from the phone alone, or undefined while it holds none. */
export interface WeeklyReviewShown {
  readonly view: WeeklyReviewView
  /** The smaller Wins of the Week judged; `held` says whether the phone still has its sheet to open. */
  readonly wins: readonly {
    readonly win: InsightView
    readonly held: boolean
  }[]
  /** The Proposals the review names that the phone holds, answered on it or still waiting. */
  readonly proposals: readonly ProposalView[]
  /** The review's own ID, which opening it marks as opened. */
  readonly id: string
  /** Whether Home offers it: of last Week and not opened yet. */
  readonly onHome: boolean
}

/** The Weekly Review the phone holds, in words, with the Proposals and Wins it names. */
export const useWeeklyReview = (): WeeklyReviewShown | undefined => {
  const review = useLiveQuery(readWeeklyReview, WEEKLY_REVIEW_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const insights = useLiveQuery(readInsightInputs, INSIGHT_TABLES)
  const proposals = useProposalViews()
  const today = useToday()
  const bestsShown = useFlag('progress-bests')
  if (review === undefined) return undefined
  const named = proposals.filter(({ id }) =>
    review.ahead.proposalIds.includes(id)
  )
  const names = new Map(events.map(({ id, name }) => [id, name]))
  const goalEventName = (id: string) => names.get(id)
  const held = new Set(insights.rows.map(({ id }) => id))
  return {
    view: weeklyReviewView({
      review,
      today: dayOf(today),
      timeOff,
      goalEventName,
      plan: current,
      changedDays: new Set(
        named
          .filter(({ answer }) => answer === null)
          .flatMap(({ changes }) => changes.map(({ date }) => date))
      ),
    }),
    wins: review.wins.flatMap((row) => {
      const win = insightView(row, {
        proposals: insights.proposals,
        thresholdProposals: insights.thresholdProposals,
        goalEventName,
        today,
        bestsShown,
        bestsActivities: insights.bestsActivities,
      })
      return win === undefined ? [] : [{ win, held: held.has(row.id) }]
    }),
    proposals: named,
    id: review.id,
    onHome: offeredOnHome(review, dayOf(today)),
  }
}

/** Opens a Proposal over the review, so answering it comes back here. */
export const reviewProposal = (id: string) =>
  router.push(`/proposal/${id}?from=Weekly Review`)

/** The first Proposal still waiting, which the screen's one filled button opens. */
export const waitingOf = (proposals: readonly ProposalView[]) =>
  proposals.find(({ answer }) => answer === null)

const MARKS = {
  kept: { icon: 'check', box: 'bg-positive-soft', tint: 'accent-positive' },
  'not-kept': { icon: 'dash', box: 'bg-surface', tint: 'accent-muted' },
} as const

function Verdict({ view }: { readonly view: WeeklyReviewView }) {
  const mark = MARKS[view.verdict]
  return (
    <View className="gap-2">
      <Text variant="caption">{view.span}</Text>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={view.title}
        className="flex-row items-start gap-2.5"
      >
        <View
          className={`size-8 items-center justify-center rounded-full ${mark.box}`}
        >
          <Icon name={mark.icon} size={18} colorClassName={mark.tint} />
        </View>
        <Text variant="heading" className="flex-1 pt-1">
          {view.title}
        </Text>
      </View>
      <Text tone="muted">{view.detail}</Text>
    </View>
  )
}

function Load({ view }: { readonly view: WeeklyReviewView }) {
  const { load, verdict } = view
  if (load === undefined) return null
  return (
    <View
      testID="weekly-review-load"
      accessible
      accessibilityLabel={`Training Load: ${load.done} of ${load.planned} planned. A Week is kept from about 80% of its plan.`}
      className="gap-2.5"
    >
      <Stacking>
        {(stacked) => (
          <View
            className={
              stacked
                ? 'gap-0.5'
                : 'flex-row items-baseline justify-between gap-2'
            }
          >
            <Text className="font-semibold">Training Load</Text>
            <Text className="tabular-nums">
              <Text className="font-semibold tabular-nums">{load.done}</Text>
              <Text tone="muted" className="tabular-nums">
                {` of ${load.planned} planned`}
              </Text>
            </Text>
          </View>
        )}
      </Stacking>
      <View className="h-2.5 justify-center">
        <View className="h-2.5 overflow-hidden rounded-full bg-surface">
          <View
            className={`h-full rounded-full ${verdict === 'kept' ? 'bg-positive' : 'bg-band'}`}
            style={{ width: `${load.fill * 100}%` }}
          />
        </View>
        {/* The line a Week is kept from, standing a little proud of the bar. */}
        <View
          className="absolute -top-1 -bottom-1 w-0.5 bg-foreground"
          style={{ left: `${KEPT_SHARE * 100}%` }}
        />
      </View>
      <Text variant="caption">
        The mark is at 80%: a Week counts as kept from about there.
      </Text>
    </View>
  )
}

function Forecasts({ view }: { readonly view: WeeklyReviewView }) {
  if (view.forecasts.length === 0) return null
  return (
    <View className="gap-3">
      {view.forecasts.map((line) => (
        <View
          key={line.goalEventId}
          accessible
          accessibilityLabel={`${line.name}. ${line.words}`}
          className="gap-1"
        >
          <Text className="font-semibold">{line.name}</Text>
          <View className="min-h-11 flex-row items-center gap-2.5">
            <View className="size-7 items-center justify-center rounded-full bg-surface">
              <Icon
                name={line.icon}
                size={16}
                colorClassName="accent-foreground"
              />
            </View>
            <Text className="flex-1">{line.words}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

function Wins({ wins }: { readonly wins: WeeklyReviewShown['wins'] }) {
  if (wins.length === 0) return null
  return (
    <View className="gap-2">
      <Text className="font-semibold">
        {wins.length === 1 ? '1 Win' : `${wins.length} Wins`}
      </Text>
      {wins.map(({ win, held }) => (
        <WinRow
          key={win.id}
          win={win}
          onOpen={held ? () => openInsight(win.id) : undefined}
        />
      ))}
    </View>
  )
}

const spokenDay = (day: AheadDay): string => {
  const held = !day.planned
    ? 'not in your plan'
    : day.workouts.length === 0
      ? 'rest'
      : day.workouts
          .map(({ sport, what }) => `${sportLabel[sport]}, ${what}`)
          .join('; ')
  const tags = [
    day.hardest ? 'the hardest day' : undefined,
    day.changes ? 'a waiting change moves it' : undefined,
  ].filter((tag) => tag !== undefined)
  return `${day.longWeekday}: ${held}${tags.length === 0 ? '' : `, ${tags.join(', ')}`}.`
}

function Tag({
  label,
  tone,
}: {
  readonly label: string
  readonly tone: 'foreground' | 'accent'
}) {
  return (
    <View
      className={`self-start rounded-md border px-2 py-0.5 ${tone === 'accent' ? 'border-accent' : 'border-foreground'}`}
    >
      <Text variant="label" tone={tone}>
        {label}
      </Text>
    </View>
  )
}

function AheadRow({ day }: { readonly day: AheadDay }) {
  const rest = day.workouts.length === 0
  return (
    <View
      testID="weekly-review-day"
      accessible
      accessibilityLabel={spokenDay(day)}
      className="min-h-12 flex-row items-start gap-3 border-b border-border py-3"
    >
      <Text variant="caption" className="w-10">
        {day.weekday}
      </Text>
      <View className="flex-1 gap-1">
        {rest ? (
          <Text tone="muted">{day.planned ? 'Rest' : 'Not in your plan'}</Text>
        ) : (
          day.workouts.map(({ sport, what }, at) => (
            <View key={at} className="flex-row items-start gap-2">
              <View className="h-5.5 justify-center">
                <View
                  className={`size-2.5 rounded-full ${SPORT_FILLS[sport]}`}
                />
              </View>
              <Text className="flex-1">{what}</Text>
            </View>
          ))
        )}
        {day.hardest || day.changes ? (
          <View className="flex-row flex-wrap gap-1.5">
            {day.hardest ? <Tag label="Hardest" tone="foreground" /> : null}
            {day.changes ? <Tag label="Changes" tone="accent" /> : null}
          </View>
        ) : null}
      </View>
    </View>
  )
}

function Ahead({ view }: { readonly view: WeeklyReviewView }) {
  return (
    <View className="gap-1">
      <View className="gap-0.5 pb-2">
        <Text variant="heading">This week</Text>
        <Text variant="caption">{view.aheadSpan}</Text>
      </View>
      {view.ahead.length === 0 ? (
        <Text variant="caption">
          Your plan on this phone has no Workouts for this week yet.
        </Text>
      ) : (
        <View testID="weekly-review-ahead">
          {view.ahead.map((day) => (
            <AheadRow key={day.day} day={day} />
          ))}
        </View>
      )}
    </View>
  )
}

function Changes({
  proposals,
}: {
  readonly proposals: readonly ProposalView[]
}) {
  if (proposals.length === 0)
    return (
      <Text testID="weekly-review-unchanged" variant="caption">
        This week is as you accepted it. Nothing to approve.
      </Text>
    )
  return (
    <View className="gap-3">
      {proposals.map((proposal) =>
        proposal.answer === null ? (
          <View
            key={proposal.id}
            testID="weekly-review-proposal"
            accessible
            className="gap-1.5 rounded-2xl border border-border bg-accent-soft p-4"
          >
            <Text variant="label" tone="accent">
              A change waits for this week
            </Text>
            <Text className="font-semibold">
              {proposal.gist ?? 'A change to your plan'}
            </Text>
            <Text variant="caption" tone="foreground">
              {`${proposal.count}. Nothing changes until you accept it.`}
            </Text>
          </View>
        ) : (
          <ProposalAnswered key={proposal.id} answer={proposal.answer} />
        )
      )}
    </View>
  )
}

/**
 * The Weekly Review, option A of the designs: the verdict first, then
 * the Training Load, the Phase, each Goal Event's Forecast and the Wins,
 * then this week day by day, as option B lists it, and what waits for it.
 */
export function WeeklyReviewContent({
  shown,
  noAnswer,
}: {
  readonly shown: WeeklyReviewShown
  /** Why TrainWise did not answer the last Update, if it did not. */
  readonly noAnswer: NoAnswer | undefined
}) {
  const { view, wins, proposals } = shown
  return (
    <View testID="weekly-review" className="gap-6">
      {noAnswer === undefined ? null : (
        <View
          testID="weekly-review-offline"
          className="flex-row items-start gap-2.5 rounded-lg bg-surface px-3.5 py-3"
        >
          <Icon
            name="offline"
            size={18}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            {`${NO_ANSWER_TITLES[noAnswer]}. This is the review this phone kept; anything you accept is sent once TrainWise can be reached.`}
          </Text>
        </View>
      )}
      <Verdict view={view} />
      <Load view={view} />
      {view.phase === undefined ? null : (
        <View className="gap-1">
          <Text className="font-semibold">{view.phase.title}</Text>
          <Text tone="muted">{view.phase.words}</Text>
        </View>
      )}
      <Forecasts view={view} />
      <Wins wins={wins} />
      <View className="border-b border-border" />
      <Ahead view={view} />
      <Changes proposals={proposals} />
    </View>
  )
}

/** One row on Home while this Week's review is current, opening it; left out otherwise. */
export function HomeWeeklyReview() {
  const shown = useWeeklyReview()
  if (shown === undefined || !shown.onHome) return null
  return (
    <HomeWeeklyReviewRow
      shown={shown}
      onOpen={() =>
        router.push(
          `/weekly-review?from=${encodeURIComponent('Waiting for you')}`
        )
      }
    />
  )
}

/** The Home row itself, for the review given. */
export function HomeWeeklyReviewRow({
  shown,
  onOpen,
}: {
  readonly shown: WeeklyReviewShown
  readonly onOpen: () => void
}) {
  const waiting = waitingOf(shown.proposals) !== undefined
  return (
    <View
      testID="home-weekly-review"
      className="rounded-2xl border border-border px-4"
    >
      <ListRow
        title="Your Weekly Review"
        detail={
          waiting ? `${shown.view.title}. A change waits.` : shown.view.title
        }
        hint="Opens last week and this week"
        onPress={onOpen}
        last
      />
    </View>
  )
}
