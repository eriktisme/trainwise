import { inArray } from 'drizzle-orm'
import { router } from 'expo-router'
import { AccessibilityInfo, Text as NativeText, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { startChange } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, intervalsConnection } from '@/db/schema'
import { keepTogether } from '@/format/format'
import { NoticedBand, useRidingInsights } from '@/insights/insights'
import type { InsightView } from '@/insights/view'
import { useToday } from '@/format/today'
import { saveChange } from '@/outbox/send'
import { tell } from '@/product-events/posthog'
import { useIntervals } from '@/providers/intervals'
import { openIntervalsSettings } from '@/providers/intervals-settings'
import { rememberedConnection } from '@/providers/remembered'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { planApproved } from '@/ui/haptics'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { fadeIn, settleIn, useReduceMotion } from '@/ui/motion'
import { Text } from '@/ui/text'
import { ZoneChip } from '@/ui/zone-chip'
import { ACTIVITY_TABLES } from '@/activities/rows'

import {
  leavesStepAtIntervals,
  type ThresholdProposalView,
  type ThresholdReminderView,
  thresholdProposalView,
  thresholdReminders,
  type ZoneLine,
} from './proposal-view'
import {
  readThresholdProposals,
  readThresholdReminders,
  rememberApproval,
  THRESHOLD_PROPOSAL_TABLES,
} from './proposals'
import { readThresholds, THRESHOLD_TABLES } from './read'

const CONNECTION_TABLES = [intervalsConnection]
const readKnownActivities = (db: Database) => {
  const ids = readThresholdProposals(db).flatMap(({ evidence }) =>
    evidence.map(({ activityId }) => activityId)
  )
  return ids.length === 0
    ? []
    : db
        .select({
          id: activities.id,
          name: activities.name,
          startedAt: activities.startedAt,
        })
        .from(activities)
        .where(inArray(activities.id, ids))
        .all()
}
const EVIDENCE_TABLES = [...THRESHOLD_PROPOSAL_TABLES, ...ACTIVITY_TABLES]

/** Every Threshold Proposal on the phone in words, leaving out any this build cannot show. */
export const useThresholdProposalViews = (): ThresholdProposalView[] => {
  const rows = useLiveQuery(readThresholdProposals, THRESHOLD_PROPOSAL_TABLES)
  const known = useLiveQuery(readKnownActivities, EVIDENCE_TABLES)
  const today = useToday()
  return rows.flatMap((row) => thresholdProposalView(row, known, today) ?? [])
}

const REMINDER_TABLES = [...THRESHOLD_PROPOSAL_TABLES, ...THRESHOLD_TABLES]
const readReminderInputs = (db: Database) => ({
  reminders: readThresholdReminders(db),
  thresholds: readThresholds(db),
})

/** The approvals still to set at Intervals.icu; a Synthetic Athlete's are never kept. */
export const useThresholdReminders = (): ThresholdReminderView[] => {
  const { reminders, thresholds } = useLiveQuery(
    readReminderInputs,
    REMINDER_TABLES
  )
  // Re-read each day, so a reminder past its 14 days goes without a new Update.
  const today = useToday()
  return thresholdReminders(
    reminders,
    (sport, measure) => {
      const held = thresholds?.sports.find((each) => each.sport === sport)
      if (held === undefined) return undefined
      return measure === 'power'
        ? held.thresholdPower
        : measure === 'pace'
          ? held.thresholdPace
          : held.thresholdHeartRate
    },
    today
  )
}

/**
 * Approving and declining save at once, with no signal too. Approving
 * changes no Threshold in TrainWise, so the phone remembers it and, for an
 * Athlete with Intervals.icu, opens the step that says to set it there.
 */
export const useThresholdAnswers = () => {
  const db = useDatabase()
  const remembered = useLiveQuery(rememberedConnection, CONNECTION_TABLES)
  const stepLeft = leavesStepAtIntervals(useIntervals().state, remembered)
  return {
    /** Whether approving leaves a step at Intervals.icu, which a Synthetic Athlete has none of. */
    oneStepLeft: stepLeft,
    approve: (id: string) =>
      startChange(db, (write) => {
        const commandId = write({
          name: 'approveThresholdProposal',
          payload: { id },
        })
        if (stepLeft) rememberApproval(db, id, commandId, new Date())
        tell('proposal_accepted', { kind: 'threshold' })
        planApproved()
        AccessibilityInfo.announceForAccessibility(
          stepLeft ? 'Accepted. One step left.' : 'Accepted.'
        )
        // Returned, so the button waits for the Update that sends it.
        return updateNow(db)
      }),
    decline: (id: string) => {
      saveChange(db, { name: 'declineThresholdProposal', payload: { id } })
      tell('proposal_declined', { kind: 'threshold' })
      AccessibilityInfo.announceForAccessibility('Declined.')
      return updateNow(db)
    },
  }
}

/** A Threshold Proposal waiting for the Athlete: the value was and now, why, and Approve, the one next step. */
export function ThresholdProposalCard({
  proposal,
  noticed,
  atIntervals,
  onOpen,
  onApprove,
  onDecline,
}: {
  readonly proposal: ThresholdProposalView
  /** What TrainWise noticed that this Proposal answers, shown above it. */
  readonly noticed?: InsightView
  /** Whether the Athlete sets it at Intervals.icu after approving. */
  readonly atIntervals: boolean
  readonly onOpen: () => void
  readonly onApprove: () => unknown
  readonly onDecline: () => unknown
}) {
  const still = useReduceMotion()
  return (
    <Animated.View
      testID="threshold-proposal"
      style={fadeIn(still)}
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      {noticed === undefined ? null : <NoticedBand insight={noticed} />}
      <View className="gap-1">
        <Text variant="heading">{proposal.title}</Text>
        <Text variant="caption" tone="foreground">
          {proposal.forWhom}. Nothing changes until you accept it
          {atIntervals ? ' and set it at Intervals.icu' : ''}.
        </Text>
      </View>
      <Text>{proposal.why}</Text>
      <View accessible accessibilityLabel={proposal.spoken} className="gap-0.5">
        <Text variant="label">{proposal.label}</Text>
        {proposal.was === undefined ? null : (
          <Text variant="caption">
            <Text variant="caption" className="font-semibold">
              Was
            </Text>{' '}
            {keepTogether(proposal.was)}
          </Text>
        )}
        <Text variant="caption" tone="foreground">
          {proposal.was === undefined ? null : (
            <>
              <Text
                variant="caption"
                tone="foreground"
                className="font-semibold"
              >
                Now
              </Text>{' '}
            </>
          )}
          {keepTogether(proposal.now)}
          {proposal.zoneGist === undefined ? '' : ` · ${proposal.zoneGist}`}
        </Text>
      </View>
      {proposal.plan === undefined ? null : (
        <View className="gap-0.5 border-t border-border pt-2.5">
          <Text variant="label">Your plan</Text>
          <Text variant="caption" tone="foreground">
            {proposal.plan}
          </Text>
        </View>
      )}
      <Button
        testID="open-threshold-proposal"
        variant="plain"
        label={proposal.seeMore}
        onPress={onOpen}
      />
      <Button
        testID="approve-threshold-proposal"
        label="Accept"
        onPress={onApprove}
      />
      <Button
        testID="decline-threshold-proposal"
        variant="outline"
        label="Decline"
        onPress={onDecline}
      />
    </Animated.View>
  )
}

const LATER =
  'TrainWise brings it in at the next sync and redrafts your plan for you to accept.'

function StepNumber({
  n,
  state,
}: {
  readonly n: number
  readonly state: 'done' | 'next' | 'later'
}) {
  const box = {
    done: 'bg-surface',
    next: 'bg-accent',
    later: 'border border-border',
  }[state]
  const label = {
    done: 'text-muted',
    next: 'text-accent-foreground',
    later: 'text-muted',
  }[state]
  return (
    <View
      className={`aspect-square min-h-6 min-w-6 items-center justify-center self-start rounded-full px-1 ${box}`}
    >
      {/* Text's tone would win over the colour on the accent, as in NumberedSteps. */}
      <NativeText className={`font-sans text-xs font-bold ${label}`}>
        {n}
      </NativeText>
    </View>
  )
}

/**
 * The step left after approving: TrainWise follows the Threshold the
 * Athlete sets at Intervals.icu, so it says to set it there, and what
 * happens once they have.
 */
export function OneStepLeft({
  reminder,
}: {
  readonly reminder: ThresholdReminderView
}) {
  return (
    <Stacking>
      {(stacked) => (
        <View accessibilityRole="list" className="gap-3">
          <View
            accessible
            accessibilityLabel="Step 1, done: Accepted in TrainWise"
            className={stacked ? 'gap-1.5' : 'flex-row gap-2.5'}
          >
            <StepNumber n={1} state="done" />
            <Text tone="muted" className="flex-1">
              Accepted in TrainWise
            </Text>
          </View>
          <View
            accessible
            accessibilityLabel={`Step 2, next: ${reminder.step}. ${reminder.where}`}
            className={stacked ? 'gap-1.5' : 'flex-row gap-2.5'}
          >
            <StepNumber n={2} state="next" />
            <View className="flex-1 gap-0.5">
              <Text className="font-semibold">{reminder.step}</Text>
              <Text variant="caption">{reminder.where}</Text>
            </View>
          </View>
          <View
            accessible
            accessibilityLabel={`Step 3: ${LATER}`}
            className={stacked ? 'gap-1.5' : 'flex-row gap-2.5'}
          >
            <StepNumber n={3} state="later" />
            <Text tone="muted" className="flex-1">
              {LATER}
            </Text>
          </View>
        </View>
      )}
    </Stacking>
  )
}

/** An approved Threshold still to set at Intervals.icu, kept until the phone sees it there or for 14 days. */
export function ThresholdReminderCard({
  reminder,
}: {
  readonly reminder: ThresholdReminderView
}) {
  const still = useReduceMotion()
  return (
    <Animated.View testID="threshold-reminder" style={fadeIn(still)}>
      {/* At the accessibility sizes the frame gives its width to the text, so "Intervals.icu" never breaks mid-word. */}
      <Stacking>
        {(stacked) => (
          <View
            className={`gap-3 border-border ${stacked ? 'border-y py-4' : 'rounded-2xl border p-4'}`}
          >
            <View className="flex-row gap-2.5">
              <Animated.View style={settleIn(still)}>
                <Icon
                  name="check"
                  size={20}
                  line="heading"
                  colorClassName="accent-positive"
                />
              </Animated.View>
              <View className="flex-1 gap-0.5">
                <Text variant="heading">Accepted. One step left.</Text>
                <Text variant="caption">{keepTogether(reminder.change)}</Text>
              </View>
            </View>
            <OneStepLeft reminder={reminder} />
            <Button
              testID="open-intervals-threshold"
              label="Open Intervals.icu"
              onPress={openIntervalsSettings}
            />
          </View>
        )}
      </Stacking>
    </Animated.View>
  )
}

/** A Threshold Proposal answered on this phone and not yet confirmed: declined, or approved by a Synthetic Athlete. */
function ThresholdAnswered({
  proposal,
}: {
  readonly proposal: ThresholdProposalView
}) {
  const still = useReduceMotion()
  const approved = proposal.answer === 'approved'
  const title = approved ? 'Accepted' : 'Declined'
  const words = approved
    ? `${proposal.label} ${proposal.now}, accepted.`
    : proposal.kept
  return (
    <View
      testID={`threshold-proposal-${approved ? 'approved' : 'declined'}`}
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

/**
 * The Threshold Proposals and the approvals still to set at Intervals.icu,
 * as cards, for Home, the Plan tab and the Athlete Profile; `from` names the
 * screen for the link back.
 */
export function ThresholdProposals({ from }: { readonly from: string }) {
  const proposals = useThresholdProposalViews()
  const reminders = useThresholdReminders()
  const riding = useRidingInsights()
  const { approve, decline, oneStepLeft } = useThresholdAnswers()
  // An approval with a reminder shows as the reminder, once.
  const shown = proposals.filter(
    (proposal) =>
      !reminders.some((reminder) => reminder.id === proposal.id) ||
      proposal.answer === null
  )
  if (shown.length === 0 && reminders.length === 0) return null
  return (
    <View className="gap-3">
      {reminders.map((reminder) => (
        <ThresholdReminderCard key={reminder.id} reminder={reminder} />
      ))}
      {shown.map((proposal) =>
        proposal.answer === null ? (
          <ThresholdProposalCard
            key={proposal.id}
            proposal={proposal}
            noticed={riding.get(proposal.id)}
            atIntervals={oneStepLeft}
            onOpen={() =>
              router.push(
                `/threshold-proposal/${proposal.id}?from=${encodeURIComponent(from)}`
              )
            }
            onApprove={() => {
              const sent = approve(proposal.id)
              if (sent !== undefined && oneStepLeft)
                router.push(`/threshold-approved/${proposal.id}`)
              return sent
            }}
            onDecline={() => decline(proposal.id)}
          />
        ) : (
          <ThresholdAnswered key={proposal.id} proposal={proposal} />
        )
      )}
    </View>
  )
}

/** One Zone's ceiling before and after, or only after for a first Threshold, read aloud once. */
export function ZoneChangeRow({
  zone,
  last,
}: {
  readonly zone: ZoneLine
  readonly last: boolean
}) {
  return (
    <Stacking>
      {(stacked) => (
        <View
          accessible
          accessibilityLabel={zone.spoken}
          className={`min-h-9 py-1.5 ${stacked ? 'gap-1' : 'flex-row items-center gap-2.5'} ${last ? '' : 'border-b border-border'}`}
        >
          <ZoneChip shade={zone.shade} badge={zone.badge} />
          <Text className={stacked ? '' : 'flex-1'}>{zone.name ?? ''}</Text>
          <View className="flex-row flex-wrap gap-x-2.5">
            {zone.before === undefined ? null : (
              <Text
                tone="muted"
                className={`tabular-nums ${stacked ? '' : 'w-20 text-right'}`}
              >
                {zone.before}
              </Text>
            )}
            <Text
              className={`font-semibold tabular-nums ${stacked ? '' : 'w-20 text-right'}`}
            >
              {stacked && zone.before !== undefined
                ? `→ ${zone.after}`
                : zone.after}
            </Text>
          </View>
        </View>
      )}
    </Stacking>
  )
}
