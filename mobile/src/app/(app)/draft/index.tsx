import { router } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { formatDayOfYear, keepTogether } from '@/format/format'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'
import { draftReview, type LanePhase } from '@/plan/draft-compare'
import {
  ApproveFooter,
  ExerciseChangeLine,
  NoDraft,
  spokenExercise,
  Tag,
  Was,
} from '@/plan/draft-parts'
import { tradeOffLines } from '@/plan/trade-offs'
import { usePlans } from '@/plan/use-plans'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { Icon } from '@/ui/icon'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

const TITLE = 'The new draft'

/** What a Draft changes from the current plan, before the Athlete approves it, read from the phone so it opens offline. */
export default function DraftReviewScreen() {
  const { current, draft, today, own } = usePlans()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  if (current === undefined || draft === undefined)
    return <NoDraft title={TITLE} />

  const review = draftReview(current, draft, today, own)
  const givesUp = tradeOffLines(draft.tradeOffs, {
    goalEvents: events,
    timeOff,
    today,
    phases: draft.phases,
  })
  const counts = [
    ...(review.moved.length === 0
      ? []
      : [
          {
            key: 'phases',
            value: String(review.moved.length),
            label: review.moved.length === 1 ? 'phase moves' : 'phases move',
          },
        ]),
    {
      key: 'days',
      value: String(review.days),
      label: review.days === 1 ? 'day changes' : 'days change',
    },
    ...(review.hours === undefined
      ? []
      : [
          {
            key: 'hours',
            value: review.hours.now,
            label: `a week, was ${review.hours.was}`,
          },
        ]),
  ]

  return (
    <Screen
      title={TITLE}
      eyebrow={`Drafted ${formatDayOfYear(draft.draftedAt, dateOf(today))}`}
      back="Plan"
      backTo="/plan"
      footer={<ApproveFooter />}
    >
      <Text testID="draft-review" className="-mt-2">
        Your plan stays as it is until you accept this.
      </Text>
      <View
        accessible
        accessibilityLabel={counts
          .map(({ value, label }) => `${value} ${label}`)
          .join(', ')}
        className="flex-row flex-wrap gap-2"
      >
        {counts.map((count) => (
          <View
            key={count.key}
            className="min-w-24 flex-1 gap-0.5 rounded-xl bg-surface p-3"
          >
            <NativeText className="font-sans text-2xl font-bold text-foreground">
              {keepTogether(count.value)}
            </NativeText>
            <Text variant="caption">{count.label}</Text>
          </View>
        ))}
      </View>
      {review.ownDropped === undefined ? null : (
        <Text testID="draft-own-dropped">{review.ownDropped}</Text>
      )}
      {review.exercises.length === 0 ? null : (
        <View testID="draft-exercises">
          <Text variant="label" accessibilityRole="header">
            Exercises
          </Text>
          {review.exercises.map((change) => (
            <View
              key={change.key}
              testID="draft-exercise"
              accessible
              accessibilityLabel={`${spokenExercise(change)}. ${change.when}`}
              className="gap-0.5 border-b border-border py-3"
            >
              <ExerciseChangeLine change={change} />
              <Text variant="caption">{keepTogether(change.when)}</Text>
            </View>
          ))}
        </View>
      )}
      {review.moved.length === 0 ? (
        <Text>
          {review.days === 0
            ? 'Every phase, workout and exercise stays the same.'
            : 'Every phase stays where it is. Open one to see which days change.'}
        </Text>
      ) : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Your season now and in the draft. ${review.moved
            .map(({ name, tag }) => `${name}, ${tag.toLowerCase()}`)
            .join('. ')}.`}
          className="gap-1.5"
        >
          <Text variant="label">Your season, now and in the draft</Text>
          <Lane name="Now" phases={review.lanes.now} />
          <Lane name="Draft" phases={review.lanes.draft} />
          <View className="flex-row justify-between pl-14">
            <NativeText className="font-sans text-xs text-muted">
              {review.ends.from}
            </NativeText>
            <NativeText className="font-sans text-xs text-muted">
              {review.ends.to}
            </NativeText>
          </View>
        </View>
      )}
      <View>
        <Text variant="label">
          {review.moved.length === 0 ? 'Phases' : 'What moves'}
        </Text>
        {review.moved.map((phase) =>
          phase.index === undefined ? (
            <View
              key={`dropped-${phase.name}`}
              accessible
              accessibilityLabel={`${phase.name}, dropped. ${phase.now}`}
              className="gap-1 border-b border-border py-3"
            >
              <View className="flex-row items-center gap-2">
                <Text className="font-semibold">{phase.name}</Text>
                <Tag text={phase.tag} />
              </View>
              <Text variant="caption">{keepTogether(phase.now)}</Text>
            </View>
          ) : (
            <PhaseRow
              key={`moved-${phase.index}`}
              index={phase.index}
              name={phase.name}
              tag={phase.tag}
              now={phase.now}
              was={phase.was}
            />
          )
        )}
        {/* With nothing moved every phase is the same, so each opens to show its changed days. */}
        {review.moved.length > 0
          ? null
          : review.same.map(({ name, days }, index) => (
              <PhaseRow
                key={name}
                index={index}
                name={name}
                tag=""
                now={days}
                was=""
              />
            ))}
      </View>
      {review.moved.length === 0 || review.same.length === 0 ? null : (
        <Text variant="caption">
          {`${review.same.map(({ name }) => name).join(', ')} ${review.same.length === 1 ? 'stays where it is' : 'stay where they are'}.`}
        </Text>
      )}
      {givesUp.length === 0 ? null : (
        <View
          testID="draft-review-trade-offs"
          accessible
          accessibilityLabel={`What it gives up. ${givesUp.join(' ')}`}
          className="gap-1"
        >
          <Text variant="label">What it gives up</Text>
          {givesUp.map((line) => (
            <Text key={line}>{line}</Text>
          ))}
        </View>
      )}
    </Screen>
  )
}

function PhaseRow({
  index,
  name,
  tag,
  now,
  was,
}: {
  readonly index: number
  readonly name: string
  readonly tag: string
  readonly now: string
  readonly was: string
}) {
  return (
    <Pressable
      testID="draft-phase-row"
      accessibilityRole="button"
      accessibilityLabel={[name, tag, now, was]
        .filter((part) => part !== '')
        .join('. ')}
      accessibilityHint="Shows its weeks, before and after"
      onPress={() => router.push(`/draft/phase/${index}`)}
      className="min-h-11 flex-row items-center gap-3 border-b border-border py-3 active:opacity-70"
    >
      <View className="flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="font-semibold">{name}</Text>
          {tag === '' ? null : <Tag text={tag} />}
        </View>
        {now === '' ? null : (
          <Text variant="caption" tone="foreground">
            {keepTogether(now)}
          </Text>
        )}
        <Was text={keepTogether(was)} />
      </View>
      <Icon name="forward" size={16} colorClassName="accent-muted" />
    </Pressable>
  )
}

function Lane({
  name,
  phases,
}: {
  readonly name: string
  readonly phases: readonly LanePhase[]
}) {
  return (
    <View className="flex-row items-center gap-2">
      <NativeText
        maxFontSizeMultiplier={1.5}
        className="w-12 font-sans text-xs text-muted"
      >
        {name}
      </NativeText>
      <View className="h-7 flex-1">
        {phases.map((phase) => (
          <View
            key={phase.key}
            className={`absolute inset-y-0 items-center justify-center overflow-hidden rounded-sm border border-background ${phase.changed ? 'bg-accent' : 'bg-band'}`}
            style={{ left: `${phase.left}%`, width: `${phase.width}%` }}
          >
            <NativeText
              // The lane is read aloud whole; a name too long for its share is cut rather than wrapped.
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
              className={`font-sans text-xs font-semibold ${phase.changed ? 'text-accent-foreground' : 'text-foreground'}`}
            >
              {phase.name}
            </NativeText>
          </View>
        ))}
      </View>
    </View>
  )
}
