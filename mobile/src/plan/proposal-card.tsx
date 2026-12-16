import { router } from 'expo-router'
import { AccessibilityInfo, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { confirmedSeasonPlanVersions, goalEvents, outbox } from '@/db/schema'
import { keepTogether } from '@/format/format'
import { readGoalEvents } from '@/goal-events/rows'
import { NoticedBand, useRidingInsights } from '@/insights/insights'
import type { InsightView } from '@/insights/view'
import { saveChange } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { planApproved } from '@/ui/haptics'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { fadeIn, settleIn, useReduceMotion } from '@/ui/motion'
import { Text } from '@/ui/text'

import {
  type ProposalChange,
  type ProposalSide,
  type ProposalView,
  proposalView,
} from './proposal-view'
import { PROPOSAL_TABLES, readProposals } from './proposals'
import {
  ACCEPTED_PROPOSAL_TABLES,
  readAcceptedProposal,
  readHeldPlan,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from './rows'
import { spokenDetail } from './workout'

const GOAL_EVENT_TABLES = [goalEvents]
const HELD_TABLES = [outbox, confirmedSeasonPlanVersions]

/** Every Proposal on the phone in words, against the Season Plan it holds. */
export const useProposalViews = (): ProposalView[] => {
  const rows = useLiveQuery(readProposals, PROPOSAL_TABLES)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const held = useLiveQuery(readHeldPlan, HELD_TABLES)
  const accepted = useLiveQuery(readAcceptedProposal, ACCEPTED_PROPOSAL_TABLES)
  const today = useToday()
  return rows.map((row) =>
    proposalView(
      row,
      current,
      { goalEvents: events, timeOff, today },
      held,
      accepted
    )
  )
}

const APPROVED = 'Your week changes with the next update.'
const DECLINED = 'Your plan stays as it is.'

/**
 * Approving and declining show at once, with no signal too; the plan itself
 * changes with the Update that brings the Version approving made.
 */
export const useProposalAnswers = () => {
  const db = useDatabase()
  return {
    approve: (id: string) => {
      saveChange(db, { name: 'approveProposal', payload: { id } })
      tell('proposal_accepted', { kind: 'plan' })
      planApproved()
      AccessibilityInfo.announceForAccessibility(`Accepted. ${APPROVED}`)
      // Returned, so the button waits for the Update that sends it and brings the plan back.
      return updateNow(db)
    },
    decline: (id: string) => {
      saveChange(db, { name: 'declineProposal', payload: { id } })
      tell('proposal_declined', { kind: 'plan' })
      AccessibilityInfo.announceForAccessibility(`Declined. ${DECLINED}`)
      return updateNow(db)
    },
  }
}

// An exercise change names the exercises, since its title and minutes stay the same.
const sideLine = (side: ProposalSide) =>
  `${side.title} · ${side.exerciseNames ?? side.detail}`
const wasLine = ({ before }: ProposalChange) =>
  before === undefined ? 'nothing planned' : sideLine(before)
const nowLine = ({ after }: ProposalChange) =>
  after === undefined ? 'removed' : sideLine(after)

/** "Thursday 10 December. Was Easy run, Run · 40 min · zone 2. Now …", for VoiceOver. */
export const spokenChange = (change: ProposalChange): string =>
  spokenDetail(
    `${change.longDay}. Was ${wasLine(change)}. Now ${nowLine(change)}.`
  )

/** "Week of 7 December: load from 235 to 210, time from 3 h 55 to 3 h 30." */
export const spokenWeek = (week: ProposalView['weeks'][number]): string =>
  `${week.label}: load from ${week.load.before} to ${week.load.after}, time from ${week.time.before} to ${week.time.after}.`

/** How a Proposal answered on this phone reads until the Update after it. */
export function ProposalAnswered({
  answer,
}: {
  readonly answer: 'approved' | 'declined'
}) {
  const still = useReduceMotion()
  const approved = answer === 'approved'
  const title = approved ? 'Accepted' : 'Declined'
  const words = approved ? APPROVED : DECLINED
  return (
    <View
      testID={`proposal-${answer}`}
      accessible
      accessibilityLabel={`${title}. ${words}`}
      className={`flex-row gap-2.5 rounded-2xl p-4 ${approved ? 'bg-positive-soft' : 'bg-surface'}`}
    >
      <Animated.View style={settleIn(still)}>
        <Icon
          name={approved ? 'check' : 'cross'}
          size={20}
          line="body"
          colorClassName={approved ? 'accent-positive' : 'accent-muted'}
        />
      </Animated.View>
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{title}</Text>
        <Text variant="caption" tone="foreground">
          {words}
        </Text>
      </View>
    </View>
  )
}

/** Advice no one should miss, such as to see a professional, marked so it never reads as one more reason. */
export function Care({ line }: { readonly line: string }) {
  return (
    // At the accessibility text sizes the mark goes above, so the words keep the width.
    <Stacking>
      {(stacked) => (
        <View
          testID="proposal-care"
          className={stacked ? 'gap-1' : 'flex-row items-start gap-2'}
        >
          <Icon
            name="caution"
            size={16}
            line="body"
            colorClassName="accent-caution"
          />
          <Text className="flex-1 font-semibold">{line}</Text>
        </View>
      )}
    </Stacking>
  )
}

/** How many changes the card lists before pointing to the screen for the rest. */
const ON_CARD = 2

/**
 * A Proposal waiting for the Athlete: why, the first changes as was and now,
 * what it does to the Week, the way to every change, and Approve, the one
 * next step, with Decline beside it.
 */
export function ProposalCard({
  proposal,
  noticed,
  onOpen,
  onApprove,
  onDecline,
}: {
  readonly proposal: ProposalView
  /** What TrainWise noticed that this Proposal answers, shown above it. */
  readonly noticed?: InsightView
  readonly onOpen: () => void
  readonly onApprove: () => unknown
  readonly onDecline: () => unknown
}) {
  const still = useReduceMotion()
  if (proposal.answer !== null)
    return <ProposalAnswered answer={proposal.answer} />
  const shown = proposal.changes.slice(0, ON_CARD)
  const more = proposal.changes.length - shown.length
  return (
    <Animated.View
      testID="proposal"
      style={fadeIn(still)}
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      {noticed === undefined ? null : <NoticedBand insight={noticed} />}
      <View className="gap-1">
        <Text variant="heading">A change to your plan</Text>
        <Text variant="caption" tone="foreground">
          {proposal.drafted}. Nothing changes until you accept it.
        </Text>
      </View>
      {proposal.gist === undefined ? null : <Text>{proposal.gist}</Text>}
      {proposal.care === undefined || proposal.care === proposal.gist ? null : (
        <Care line={proposal.care} />
      )}
      {/* A plan that no longer holds its changes leaves none to list, and no gap. */}
      {shown.length === 0 ? null : (
        <View className="gap-2.5">
          {shown.map((change) => (
            <View
              key={change.key}
              accessible
              accessibilityLabel={spokenChange(change)}
              className="gap-0.5"
            >
              <Text variant="label">{change.day}</Text>
              <Text variant="caption">
                <Text variant="caption" className="font-semibold">
                  Was
                </Text>{' '}
                {keepTogether(wasLine(change))}
              </Text>
              <Text variant="caption" tone="foreground">
                <Text
                  variant="caption"
                  tone="foreground"
                  className="font-semibold"
                >
                  Now
                </Text>{' '}
                {keepTogether(nowLine(change))}
              </Text>
            </View>
          ))}
          {more === 0 ? null : (
            <Text variant="caption">
              {more === 1 ? 'and 1 more' : `and ${more} more`}
            </Text>
          )}
        </View>
      )}
      {proposal.weeks.map((week) => (
        <View
          key={week.label}
          accessible
          accessibilityLabel={spokenWeek(week)}
          className="gap-0.5 border-t border-border pt-2.5"
        >
          <Text variant="label">{week.label}</Text>
          <Text variant="caption" tone="foreground">
            {keepTogether(
              `Load ${week.load.before} → ${week.load.after} · ${week.time.before} → ${week.time.after}`
            )}
          </Text>
        </View>
      ))}
      <Button
        testID="open-proposal"
        variant="plain"
        label="See every change and why"
        onPress={onOpen}
      />
      {proposal.cannotAccept === undefined ? (
        <Button testID="approve-proposal" label="Accept" onPress={onApprove} />
      ) : (
        <Text
          testID="proposal-cannot-accept"
          variant="caption"
          tone="foreground"
        >
          {proposal.cannotAccept}
        </Text>
      )}
      <Button
        testID="decline-proposal"
        variant="outline"
        label="Decline"
        onPress={onDecline}
      />
    </Animated.View>
  )
}

/** The Proposals on the phone as cards, for Home and the Plan tab; `from` names the screen for the link back. */
export function Proposals({ from }: { readonly from: string }) {
  const proposals = useProposalViews()
  const riding = useRidingInsights()
  const { approve, decline } = useProposalAnswers()
  if (proposals.length === 0) return null
  return (
    <View className="gap-3">
      {proposals.map((proposal) => (
        <ProposalCard
          key={proposal.id}
          proposal={proposal}
          noticed={riding.get(proposal.id)}
          onOpen={() => router.push(`/proposal/${proposal.id}?from=${from}`)}
          onApprove={() => approve(proposal.id)}
          onDecline={() => decline(proposal.id)}
        />
      ))}
    </View>
  )
}
