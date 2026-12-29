import type { ReportPain } from '@repo/contracts'
import { router } from 'expo-router'
import { AccessibilityInfo, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { gotNoAnswer } from '@/api/status'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { formatLongDay } from '@/format/format'
import { saveChange } from '@/outbox/send'
import {
  AREA_NAMES,
  type PainAdvice,
  painAdvice,
  SEVERITY_CHOICES,
} from '@/pain/advice'
import { PainAdviceCard, useComingDays } from '@/pain/pain-sheet'
import { PAIN_REPORT_TABLES, readPainReports } from '@/pain/rows'
import { COMING_DAYS_WORDS } from '@/pain/report'
import { dayOf } from '@/plan/days'
import {
  ProposalCard,
  useProposalAnswers,
  useProposalViews,
} from '@/plan/proposal-card'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { saved } from '@/ui/haptics'
import { Icon } from '@/ui/icon'
import { fadeIn, useReduceMotion } from '@/ui/motion'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'

import { painDraftView } from './pain-draft'
import { answerPainDraft } from './rows'
import type { TurnRow } from './turn'

// Said once no Proposal is on the phone, which is also so once the Athlete answered one, so it never says none came.
const KEEPS_TO_IT =
  'Keep to the advice above, whatever your plan shows. TrainWise keeps to it in every plan it makes.'

/** The Pain Reports the Coach drafted in a turn, each confirmed with a tap before anything is kept. */
export function PainDrafts({
  turn,
  superseded,
}: {
  readonly turn: TurnRow
  /** Drafts a newer one from the same day stands in for. */
  readonly superseded: ReadonlySet<string>
}) {
  return turn.painDrafts.map((draft) => (
    <PainDraftCard
      key={draft.id}
      turn={turn}
      draft={draft}
      superseded={superseded.has(draft.id)}
    />
  ))
}

function PainDraftCard({
  turn,
  draft,
  superseded,
}: {
  readonly turn: TurnRow
  readonly draft: ReportPain
  readonly superseded: boolean
}) {
  const db = useDatabase()
  const today = useToday()
  const reports = useLiveQuery(readPainReports, PAIN_REPORT_TABLES)
  const view = painDraftView({
    draft,
    askedAt: turn.askedAt,
    today,
    answer: turn.painAnswers[draft.id],
    reports,
    superseded,
  })

  const report = () => {
    const earlier = readPainReports(db)
    saveChange(db, { name: 'reportPain', payload: draft })
    const { area, severity, changesMovement } = draft
    answerPainDraft(db, turn.id, draft.id, {
      sent: { area, severity, changesMovement },
    })
    // Reporting pain is not a refusal, so it is the saved-form tap, never the warning.
    saved()
    const advice = painAdvice(
      { ...draft, reportedOn: dayOf(new Date()) },
      earlier
    )
    AccessibilityInfo.announceForAccessibility(
      [advice.title, advice.urgent].filter(Boolean).join('. ')
    )
    // The Proposal easing the coming days arrives with an Update.
    return updateNow(db)
  }
  if (view.state === 'reported')
    return view.today ? (
      <ReportedToday
        report={view.kept}
        line={view.line}
        advice={painAdvice(view.kept, reports)}
      />
    ) : (
      <Line icon="check">{view.line}</Line>
    )
  if (view.state === 'superseded')
    return (
      <Line icon="clock" testID="pain-draft-superseded">
        The newer draft below stands in for this one, so it is reported once.
      </Line>
    )
  if (view.state === 'stale')
    return (
      <StaleDraft
        draftedAt={turn.askedAt}
        stop={view.stop}
        onTellAgain={() => router.push('/pain?from=Coach')}
      />
    )
  if (view.state === 'declined')
    return <DeclinedDraft stop={view.stop} onReport={report} />
  return (
    <DraftCard
      draft={draft}
      onReport={report}
      onChange={() =>
        router.push({
          pathname: '/pain',
          params: { from: 'Coach', turn: turn.id, draft: draft.id },
        })
      }
      onDecline={() => answerPainDraft(db, turn.id, draft.id, 'declined')}
    />
  )
}

/** The stop advice a draft's answers call for, kept in sight though nothing was reported. */
function WithStop({
  stop,
  children,
}: {
  readonly stop: PainAdvice | undefined
  readonly children: React.ReactNode
}) {
  if (stop === undefined) return children
  return (
    <View className="gap-3">
      <PainAdviceCard advice={stop} />
      {children}
    </View>
  )
}

/** A draft from an earlier day, which can no longer be sent as drafted. */
export function StaleDraft({
  draftedAt,
  stop,
  onTellAgain,
}: {
  readonly draftedAt: Date
  readonly stop?: PainAdvice
  readonly onTellAgain: () => unknown
}) {
  return (
    <WithStop stop={stop}>
      <Box testID="pain-draft-stale">
        <View className="flex-row items-start gap-2">
          <Icon
            name="clock"
            size={18}
            line="body"
            colorClassName="accent-foreground"
          />
          <Text className="flex-1 font-semibold">
            {`This draft is from ${formatLongDay(draftedAt)}`}
          </Text>
        </View>
        <Text variant="caption" tone="foreground">
          A report says how it hurts now. If it still hurts, tell TrainWise how
          it is today.
        </Text>
        <View className="self-start">
          <Button
            testID="pain-draft-something-hurts"
            variant="outline"
            label="Something hurts"
            onPress={onTellAgain}
          />
        </View>
      </Box>
    </WithStop>
  )
}

/** A draft the Athlete chose Not now for, on this phone, which they can still report that day. */
export function DeclinedDraft({
  stop,
  onReport,
}: {
  readonly stop?: PainAdvice
  readonly onReport: () => unknown
}) {
  return (
    <WithStop stop={stop}>
      <Box testID="pain-draft-declined">
        <Text className="font-semibold">Not reported</Text>
        <Text variant="caption" tone="foreground">
          Nothing was kept, and your plan stays as it is. If it starts to hurt
          more, tap Something hurts on Home.
        </Text>
        <View className="self-start">
          <Button
            testID="pain-draft-undo"
            variant="outline"
            label="Report it after all"
            onPress={onReport}
          />
        </View>
      </Box>
    </WithStop>
  )
}

/** A Pain Report the Coach drafted, waiting for the Athlete's tap: Report it, the one next step. */
export function DraftCard({
  draft,
  onReport,
  onChange,
  onDecline,
}: {
  readonly draft: ReportPain
  readonly onReport: () => unknown
  readonly onChange: () => unknown
  readonly onDecline: () => unknown
}) {
  const still = useReduceMotion()
  const severity = SEVERITY_CHOICES.find(
    ({ value }) => value === draft.severity
  )
  const rows = [
    { label: 'Where', value: AREA_NAMES[draft.area], detail: undefined },
    {
      label: 'How much',
      value: severity?.title ?? draft.severity,
      detail: severity?.detail,
    },
    {
      label: 'Movement',
      value: draft.changesMovement
        ? 'It changes how I move'
        : 'I move as usual',
      detail: undefined,
    },
  ]
  return (
    <Animated.View
      testID="pain-draft"
      style={fadeIn(still)}
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          Report this pain?
        </Text>
        <Text variant="caption" tone="foreground">
          The Coach drafted it from what you said. Nothing is kept until you
          report it.
        </Text>
      </View>
      <View className="gap-2">
        {rows.map(({ label, value, detail }) => (
          <View
            key={label}
            accessible
            accessibilityLabel={`${label}: ${value}${detail === undefined ? '' : `, ${detail}`}`}
            className="gap-0.5"
          >
            <Text variant="label">{label}</Text>
            <Text className="font-medium">{value}</Text>
            {detail === undefined ? null : (
              <Text variant="caption">{detail}</Text>
            )}
          </View>
        ))}
      </View>
      <Button testID="pain-draft-report" label="Report it" onPress={onReport} />
      {/* Pulled down by the plain buttons' own padding, so the card is as roomy below as above. */}
      <View className="-mb-2 flex-row flex-wrap justify-between gap-x-4">
        <Button
          testID="pain-draft-change"
          variant="plain"
          label="Change answers"
          onPress={onChange}
        />
        <Button
          testID="pain-draft-decline"
          variant="plain"
          label="Not now"
          onPress={onDecline}
        />
      </View>
    </Animated.View>
  )
}

/** Reported today: the advice, worked out on the phone, then the change easing the coming days once it arrives. */
function ReportedToday({
  report,
  line,
  advice,
}: {
  readonly report: ReportPain
  readonly line: string
  readonly advice: PainAdvice
}) {
  const still = useReduceMotion()
  const coming = useComingDays(report.id)
  const proposals = useProposalViews()
  const { approve, decline } = useProposalAnswers()
  const proposal =
    coming.state === 'arrived'
      ? proposals.find(({ id }) => id === coming.proposalId)
      : undefined
  return (
    <Animated.View
      testID="pain-draft-reported"
      style={fadeIn(still)}
      className="gap-3"
    >
      <Line icon="check">{line}</Line>
      <PainAdviceCard advice={advice} />
      <Waiting
        waiting={coming.state === 'waiting'}
        longer="This is taking longer than usual. The change shows on Home when it is ready."
        placeholder={
          <Placeholder label="Easing your coming days">
            <View className="gap-2 rounded-2xl bg-surface p-4">
              <PlaceholderBlock className="h-3.5 w-2/3" />
              <PlaceholderBlock className="h-3.5 w-11/12" />
            </View>
          </Placeholder>
        }
      >
        {coming.state === 'waiting' || coming.state === 'arrived' ? null : (
          <Line
            icon={
              gotNoAnswer(coming.state)
                ? 'offline'
                : coming.state === 'failed' || coming.state === 'refused'
                  ? 'caution'
                  : 'check'
            }
            testID={`pain-coming-${coming.state.replaceAll(' ', '-')}`}
          >
            {coming.state === 'nothing to change'
              ? KEEPS_TO_IT
              : COMING_DAYS_WORDS[coming.state]}
          </Line>
        )}
      </Waiting>
      {proposal === undefined ? null : (
        <ProposalCard
          proposal={proposal}
          onOpen={() => router.push(`/proposal/${proposal.id}?from=Coach`)}
          onApprove={() => approve(proposal.id)}
          onDecline={() => decline(proposal.id)}
        />
      )}
    </Animated.View>
  )
}

function Box({
  testID,
  children,
}: {
  readonly testID: string
  readonly children: React.ReactNode
}) {
  const still = useReduceMotion()
  return (
    <Animated.View
      testID={testID}
      style={fadeIn(still)}
      className="gap-2 rounded-2xl bg-surface p-4"
    >
      {children}
    </Animated.View>
  )
}

function Line({
  icon,
  testID,
  children,
}: {
  readonly icon: 'check' | 'offline' | 'caution' | 'clock'
  readonly testID?: string
  readonly children: string
}) {
  return (
    <View testID={testID} className="flex-row items-start gap-2">
      <Icon
        name={icon}
        size={16}
        line="caption"
        colorClassName={
          icon === 'check' ? 'accent-positive' : 'accent-foreground'
        }
      />
      <Text variant="caption" tone="foreground" className="flex-1">
        {children}
      </Text>
    </View>
  )
}
