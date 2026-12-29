import { router } from 'expo-router'
import { ActivityIndicator, View } from 'react-native'
import Animated from 'react-native-reanimated'

import {
  ProposalCard,
  useProposalAnswers,
  useProposalViews,
} from '@/plan/proposal-card'
import { Button } from '@/ui/button'
import { CopyMenu } from '@/ui/copy-menu'
import { Icon } from '@/ui/icon'
import { fadeIn, useReduceMotion } from '@/ui/motion'
import { LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import type { CoachTurnOutcome } from '@/db/schema'
import { subscribeAgain } from '@/subscription/ended'
import { formatLongDay } from '@/format/format'
import { WITHOUT_COACH } from '@/pain/advice'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { readUpdate, UPDATE_TABLES } from '@/update/state'

import { CoachCardView } from './cards/coach-card'
import {
  CARD_NOW_TABLES,
  nowOf,
  readCardNow,
  workoutTitleOf,
} from './cards/now'
import { changedSince } from './cards/view'

import { PainDrafts } from './pain-draft-card'
import { TimeOffDrafts } from './time-off-draft-card'
import { pausedUntil, stepsOf, toolsInBrief, type TurnRow } from './turn'

const readUpdatedAt = (db: Database) => readUpdate(db)?.updatedAt ?? null

function Question({ text }: { readonly text: string }) {
  return (
    <CopyMenu text={text}>
      <View
        accessible
        accessibilityLabel={`You: ${text}`}
        className="max-w-[85%] self-end rounded-3xl rounded-br-md bg-surface px-3.5 py-2.5"
      >
        <Text>{text}</Text>
      </View>
    </CopyMenu>
  )
}

/** In place of a question for a turn the Coach took on its own, since the Athlete asked nothing. */
export function Unasked({
  words = 'The Coach looked into what TrainWise noticed, without being asked.',
}: {
  readonly words?: string
}) {
  return (
    <View testID="coach-unasked" className="flex-row items-start gap-1.5">
      <Icon
        name="coach"
        size={16}
        line="caption"
        colorClassName="accent-muted"
      />
      <Text variant="caption" className="flex-1">
        {words}
      </Text>
    </View>
  )
}

const paragraphsOf = (text: string) =>
  text.split(/\n\s*\n/).filter((each) => each.trim() !== '')

/** The answer in short paragraphs, as the Coach writes it. */
function Answer({ paragraphs }: { readonly paragraphs: readonly string[] }) {
  if (paragraphs.length === 0) return null
  return (
    <CopyMenu text={paragraphs.map((each) => each.trim()).join('\n\n')}>
      <View testID="coach-answer" className="gap-3">
        {paragraphs.map((paragraph, at) => (
          <Text key={at}>{paragraph.trim()}</Text>
        ))}
      </View>
    </CopyMenu>
  )
}

/** A card the Coach showed, with what moved on the phone since it answered. */
function TurnCard({ card }: { readonly card: NonNullable<TurnRow['card']> }) {
  const phone = useLiveQuery(readCardNow, CARD_NOW_TABLES)
  const today = dayOf(useToday())
  return (
    <CoachCardView
      card={card}
      today={today}
      changed={changedSince(card, nowOf(card, phone))}
      workoutTitle={workoutTitleOf(card, phone)}
    />
  )
}

/** What the Coach is doing while it answers: Thinking at once, then each tool in words. */
function Working({ tools }: { readonly tools: readonly string[] }) {
  const still = useReduceMotion()
  const steps = stepsOf(tools)
  const shown =
    steps.length === 0 ? [{ words: 'Thinking', current: true }] : steps
  return (
    <View
      testID="coach-working"
      accessibilityLiveRegion="polite"
      className="gap-1.5"
    >
      {shown.map(({ words, current }) => (
        <View key={words} className="min-h-5 flex-row items-center gap-2">
          {current ? (
            <ActivityIndicator
              size="small"
              animating={!still}
              hidesWhenStopped={false}
              colorClassName="accent-accent"
            />
          ) : (
            <Icon
              name="check"
              size={16}
              line="caption"
              colorClassName="accent-muted"
            />
          )}
          <Text variant="caption" tone={current ? 'foreground' : 'muted'}>
            {current ? `${words}…` : words}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** A Proposal the Coach drafted: the same card as on Home, approved the same way. */
function Drafted({ turn }: { readonly turn: TurnRow }) {
  const proposals = useProposalViews()
  const { approve, decline } = useProposalAnswers()
  const updatedAt = useLiveQuery(readUpdatedAt, UPDATE_TABLES)
  return turn.proposalIds.map((id) => {
    const proposal = proposals.find((each) => each.id === id)
    if (proposal !== undefined)
      return (
        <ProposalCard
          key={id}
          proposal={proposal}
          onOpen={() => router.push(`/proposal/${id}?from=Coach`)}
          onApprove={() => approve(id)}
          onDecline={() => decline(id)}
        />
      )
    // Not on the phone after an Update that finished since: answered or withdrawn.
    const arriving =
      turn.outcome === null || updatedAt === null || updatedAt < turn.askedAt
    return arriving ? (
      <LoadingState key={id} label="Bringing in the change for you to accept" />
    ) : (
      <Text key={id} variant="caption">
        This change is no longer waiting for you. Your plan shows what you
        accepted.
      </Text>
    )
  })
}

// The API refused it for want of access: a subscription or free time that ended, or none yet.
function WithoutAccess() {
  return (
    <View
      testID="subscription-ended-turn"
      className="gap-2 rounded-xl bg-surface p-3"
    >
      <Text className="text-md font-medium">
        The Coach comes with a subscription, so nothing was sent to Anthropic.
      </Text>
      <View className="self-start">
        <Button variant="outline" label="Subscribe" onPress={subscribeAgain} />
      </View>
    </View>
  )
}

/** How a turn ended when the Coach did not answer, with a way to ask again where that can help. */
// Each way a turn can end without an answer that Try again can mend, and how it is said.
const UNANSWERED: Partial<
  Record<
    CoachTurnOutcome,
    { readonly icon: 'offline' | 'caution' | 'clock'; readonly words: string }
  >
> = {
  dropped: {
    icon: 'offline',
    words: 'The connection dropped before the Coach finished.',
  },
  failed: {
    icon: 'caution',
    words: 'Something went wrong before the Coach finished.',
  },
  'still answering': {
    icon: 'clock',
    words: 'The Coach is still answering this. Try again in a few minutes.',
  },
  'rate limited': {
    icon: 'clock',
    words: 'Too many messages at once. Try again in a minute.',
  },
  'signed out': {
    icon: 'caution',
    words:
      'TrainWise could not check it is you. Sign in again, then try again.',
  },
}

const readLimitRaisedAt = (db: Database) =>
  readUpdate(db)?.coachLimitRaisedAt ?? null

/** That the month's limit stopped this message: until when, or that it no longer does. */
function OverCap({ turn }: { readonly turn: TurnRow }) {
  const until = pausedUntil(
    turn,
    dayOf(useToday()),
    useLiveQuery(readLimitRaisedAt, UPDATE_TABLES)
  )
  return (
    <View
      testID="coach-over-cap"
      accessible
      className="flex-row items-start gap-2.5 rounded-xl bg-surface p-3"
    >
      <Icon
        name="clock"
        size={20}
        line={20}
        colorClassName="accent-foreground"
      />
      <View className="flex-1 gap-0.5">
        <Text className="text-md font-medium">
          {until === undefined
            ? 'The Coach had reached its limit for the month'
            : 'The Coach has reached this month’s limit'}
        </Text>
        <Text variant="caption" tone="foreground">
          {until === undefined
            ? 'That has passed, so you can ask this again.'
            : `It answers again on ${formatLongDay(new Date(`${until}T00:00:00`))}. Your plan, changes waiting and Something hurts work as usual.`}
        </Text>
      </View>
    </View>
  )
}

function Ending({
  turn,
  onRetry,
}: {
  readonly turn: TurnRow
  readonly onRetry: () => unknown
}) {
  if (turn.outcome === 'declined')
    return (
      <Text variant="caption" tone="foreground">
        The Coach could not answer that. Try asking another way.
      </Text>
    )
  if (turn.outcome === 'over cap') return <OverCap turn={turn} />
  // Turning it on happens on the Coach tab, which says what it sends to Anthropic first.
  if (turn.outcome === 'coach off')
    return (
      <View testID="coach-off-turn" className="gap-2 rounded-xl bg-surface p-3">
        <View className="flex-row items-start gap-2">
          <Icon
            name="caution"
            size={18}
            line={20}
            colorClassName="accent-foreground"
          />
          <Text className="flex-1 text-md font-medium">
            The Coach is off, so nothing was sent to Anthropic.
          </Text>
        </View>
        <View className="self-start">
          <Button
            variant="outline"
            label="Turn the Coach on"
            onPress={() => router.navigate('/coach')}
          />
        </View>
      </View>
    )
  if (turn.outcome === 'subscription ended') return <WithoutAccess />
  const unanswered = UNANSWERED[turn.outcome ?? 'answered']
  if (unanswered !== undefined)
    return (
      <View testID="coach-dropped" className="gap-2 rounded-xl bg-surface p-3">
        <View className="flex-row items-start gap-2">
          <Icon
            name={unanswered.icon}
            size={18}
            line={20}
            colorClassName="accent-foreground"
          />
          <Text className="flex-1 text-md font-medium">{unanswered.words}</Text>
        </View>
        <View className="self-start">
          <Button variant="outline" label="Try again" onPress={onRetry} />
        </View>
      </View>
    )
  return null
}

/** What to do in pain when the Coach gives no answer: TrainWise's own fixed words, so they show with no signal. */
export function WithoutCoach() {
  return (
    <View testID="coach-without-answer">
      <Text variant="caption" tone="foreground">
        {WITHOUT_COACH}
      </Text>
      <Button
        variant="plain"
        label="Something hurts"
        onPress={() => router.push('/pain?from=Coach')}
      />
    </View>
  )
}

/** One message to the Coach and its answer, as it streams in and once settled. */
export function TurnView({
  turn,
  superseded,
  advised,
  onRetry,
}: {
  readonly turn: TurnRow
  /** Whether what to do in pain shows under it, as `adviceAfter` picks. */
  readonly advised: boolean
  /** The Conversation's drafts a newer one from the same day stands in for. */
  readonly superseded: ReadonlySet<string>
  /** Sends the same message again; TrainWise never asks the model twice for it. */
  readonly onRetry: () => unknown
}) {
  const still = useReduceMotion()
  const answering = turn.outcome === null
  const brief = toolsInBrief(turn.tools)
  const paragraphs = paragraphsOf(turn.answer)
  return (
    <Animated.View style={fadeIn(still)} className="gap-3">
      {turn.activityId !== null ? (
        <Unasked words="The Coach looked back on this Workout, without being asked." />
      ) : turn.insightId === null ? (
        <Question text={turn.question} />
      ) : (
        <Unasked />
      )}
      {answering || turn.answer !== '' ? (
        <Text
          testID="coach-ai-label"
          variant="label"
          tone="muted"
          accessibilityLabel="The Coach, an AI"
        >
          Coach · AI
        </Text>
      ) : null}
      {answering ? <Working tools={turn.tools} /> : null}
      {!answering && brief !== undefined ? (
        <View className="flex-row items-start gap-1.5">
          <Icon
            name="check"
            size={16}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            {brief}
          </Text>
        </View>
      ) : null}
      {/* With a card, the verdict sits above it and the question or next step below. */}
      <Answer
        paragraphs={turn.card === null ? paragraphs : paragraphs.slice(0, 1)}
      />
      {turn.card === null ? null : <TurnCard card={turn.card} />}
      {turn.card === null ? null : <Answer paragraphs={paragraphs.slice(1)} />}
      <PainDrafts turn={turn} superseded={superseded} />
      <TimeOffDrafts turn={turn} />
      <Drafted turn={turn} />
      <Ending turn={turn} onRetry={onRetry} />
      {advised ? <WithoutCoach /> : null}
    </Animated.View>
  )
}
