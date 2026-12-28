import { router } from 'expo-router'
import { AccessibilityInfo, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { confirmedSeasonPlanVersions, outbox } from '@/db/schema'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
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

import { ChangeRows, WeekLoads } from './proposal-parts'
import { type ProposalView, proposalView } from './proposal-view'
import { PROPOSAL_TABLES, readProposals } from './proposals'
import {
  ACCEPTED_PROPOSAL_TABLES,
  readAcceptedProposal,
  readHeldPlan,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from './rows'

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
    approve: (id: string) =>
      startChange(db, (write) => {
        write({ name: 'approveProposal', payload: { id } })
        tell('proposal_accepted', { kind: 'plan' })
        planApproved()
        AccessibilityInfo.announceForAccessibility(`Accepted. ${APPROVED}`)
        // Returned, so the button waits for the Update that sends it and brings the plan back.
        return updateNow(db)
      }),
    decline: (id: string) => {
      saveChange(db, { name: 'declineProposal', payload: { id } })
      tell('proposal_declined', { kind: 'plan' })
      AccessibilityInfo.announceForAccessibility(`Declined. ${DECLINED}`)
      return updateNow(db)
    },
  }
}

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

/**
 * A Proposal waiting for the Athlete: why, every change as what was and what
 * it becomes, what it does to each Week's load, the way to why, and Accept,
 * the one next step, with Decline beside it.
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
      {proposal.changes.length === 0 ? null : (
        <ChangeRows changes={proposal.changes} />
      )}
      <WeekLoads weeks={proposal.weeks} />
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
