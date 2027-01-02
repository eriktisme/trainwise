import type { ActivityQuestion, QuestionAnswer } from '@repo/contracts'
import { and, eq } from 'drizzle-orm'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import type { Database } from '@/db/database'
import { outbox } from '@/db/schema'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { formatWeekday } from '@/format/format'
import { dismissRefused, QUESTION_CLOSED, OUTBOX_TABLES } from '@/outbox/outbox'
import { saveChange } from '@/outbox/send'
import { dateOf, dayOf } from '@/plan/days'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { fadeIn, settleIn, useReduceMotion } from '@/ui/motion'
import { useSavedConfirmation } from '@/ui/saved'
import { Text } from '@/ui/text'

import {
  comparisonOf,
  gapOf,
  isOpen,
  newestWaiting,
  QUESTION_ANSWERS,
  untilWords,
  yourView,
} from './question'
import type { readActivities } from './rows'

type ActivityRow = ReturnType<typeof readActivities>[number]

const labelOf = (answer: QuestionAnswer) =>
  QUESTION_ANSWERS.find(({ value }) => value === answer)?.label ?? ''

/**
 * Answers the question in one tap, saved as a Command so it shows at once,
 * with or without signal. "It hurt" opens Something hurts, tied to this
 * Activity, so pain is asked the same way everywhere.
 */
const useAnswer = (activityId: string, from: string) => {
  const db = useDatabase()
  const { confirm, mark } = useSavedConfirmation()
  const answer = (value: QuestionAnswer) => {
    if (value === 'it-hurt') {
      router.push({ pathname: '/pain', params: { from, activity: activityId } })
      return
    }
    saveChange(db, {
      name: 'answerActivityQuestion',
      payload: { activityId, answer: value },
    })
    confirm()
    void updateNow(db)
  }
  return { answer, mark }
}

/** The question waiting about an Activity: the gap, the last day to answer, and four answers. */
export function QuestionCard({
  activity,
  question,
  today,
  from,
  onAnswer,
}: {
  readonly activity: ActivityRow
  readonly question: ActivityQuestion
  readonly today: string
  /** The screen it sits on, for the link back from the pain sheet's Proposal. */
  readonly from: string
  /** Called after each answer, such as to fold the card. */
  readonly onAnswer?: () => void
}) {
  const still = useReduceMotion()
  const { answer, mark } = useAnswer(activity.id, from)
  const gap = gapOf(question, comparisonOf(activity), activity.sport)
  const asked = `${gap} Why?`
  return (
    <Animated.View
      testID="activity-question"
      style={fadeIn(still)}
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <View className="gap-1">
        <Text variant="caption" tone="foreground">
          {`${formatWeekday(activity.startedAt)} · ${activity.name} · ${untilWords(question.expiresOn, today)}`}
        </Text>
        {/* At the accessibility text sizes the check sits under the heading, so the heading keeps the card's width. */}
        <Stacking>
          {(stacked) => (
            <View
              className={
                stacked
                  ? 'items-start gap-1'
                  : 'flex-row items-start justify-between gap-2'
              }
            >
              <Text
                variant="heading"
                accessibilityRole="header"
                className={stacked ? '' : 'flex-1'}
              >
                {asked}
              </Text>
              {mark}
            </View>
          )}
        </Stacking>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={asked}>
        <ChoiceGrid
          items={QUESTION_ANSWERS}
          columns={2}
          keyOf={({ value }) => value}
          render={({ value, label }) => (
            <Choice
              kind="radio"
              testID={`question-${value}`}
              label={label}
              accessibilityLabel={
                value === 'it-hurt' ? `${label}, opens Something hurts` : label
              }
              selected={question.answer === value}
              onPress={() => {
                answer(value)
                onAnswer?.()
              }}
            />
          )}
        />
      </View>
      <Text variant="caption">
        One tap saves it, kept as your view beside what the watch measured.
      </Text>
    </Animated.View>
  )
}

/** What the Athlete said, apart from what was measured, and the way to change it while the question is open. */
export function YourView({
  activity,
  question,
  answer,
  today,
  onChange,
}: {
  readonly activity: ActivityRow
  readonly question: ActivityQuestion
  readonly answer: QuestionAnswer
  readonly today: string
  readonly onChange: () => void
}) {
  const gap = gapOf(question, comparisonOf(activity), activity.sport)
  return (
    <View
      testID="your-view"
      className="items-start gap-1 rounded-2xl bg-surface px-4 pt-4 pb-1"
    >
      <Text variant="label">Your view</Text>
      <Text>{`${gap} ${yourView(answer)}`}</Text>
      {isOpen(question, today) ? (
        <Button
          testID="change-question-answer"
          variant="plain"
          label="Change your answer"
          onPress={onChange}
        />
      ) : (
        <View className="h-3" />
      )}
    </View>
  )
}

/** Home's card, once answered: what was said, folded, with the way to change it. */
function Answered({
  activity,
  answer,
  onChange,
}: {
  readonly activity: ActivityRow
  readonly answer: QuestionAnswer
  readonly onChange: () => void
}) {
  const still = useReduceMotion()
  return (
    <View
      testID="question-answered"
      className="items-start gap-1 rounded-2xl bg-surface px-4 pt-4 pb-1"
    >
      <View
        accessible
        accessibilityLabel={`Saved: ${labelOf(answer).toLowerCase()}`}
        className="flex-row items-center gap-2"
      >
        <Animated.View style={settleIn(still)}>
          <Icon name="check" size={20} colorClassName="accent-positive" />
        </Animated.View>
        <Text className="font-medium">{`Saved: ${labelOf(answer).toLowerCase()}.`}</Text>
      </View>
      <Text variant="caption">
        {`Kept as your view of ${formatWeekday(activity.startedAt)}'s ${activity.name}, beside what the watch measured.`}
      </Text>
      <Button
        testID="change-question-answer"
        variant="plain"
        label="Change"
        onPress={onChange}
      />
    </View>
  )
}

/** Answers TrainWise refused because the question had closed, kept until the Athlete has read why. */
const readClosedAnswers = (db: Database) =>
  db
    .select({ id: outbox.id, payload: outbox.payload })
    .from(outbox)
    .where(
      and(
        eq(outbox.status, 'refused'),
        eq(outbox.name, 'answerActivityQuestion'),
        eq(outbox.reason, QUESTION_CLOSED)
      )
    )
    .all()
    .map(({ id, payload }) => ({
      id,
      activityId: (payload as { readonly activityId: string }).activityId,
    }))

/**
 * Says calmly that an answer made with no signal reached TrainWise after
 * the question had closed. Not an error, so no warning: nothing else
 * changes, and "it hurt" is never refused this way, as its pain always goes.
 */
function ClosedAnswer({ id }: { readonly id: string }) {
  const db = useDatabase()
  return (
    <View
      testID="question-closed"
      className="items-start gap-1 rounded-2xl bg-surface px-4 pt-4 pb-1"
    >
      <Text className="font-semibold">The question had closed</Text>
      <Text>
        Your answer reached TrainWise after the question closed, so it was not
        kept. Nothing else changes.
      </Text>
      <Button
        testID="question-closed-ok"
        variant="plain"
        label="OK"
        onPress={() => dismissRefused(db, id)}
      />
    </View>
  )
}

/**
 * A question that closed unanswered, such as one a Notification still
 * pointed to, said as calmly as an answer that came too late.
 */
function Unanswered({ expiresOn }: { readonly expiresOn: string }) {
  return (
    <View
      testID="question-expired"
      className="gap-1 rounded-2xl bg-surface px-4 py-4"
    >
      <Text className="font-semibold">The question has closed</Text>
      <Text>
        {`TrainWise asked about this one until ${formatWeekday(dateOf(expiresOn))}. Nothing else changes.`}
      </Text>
    </View>
  )
}

const choose = <T,>(_: T, next: T): T => next

/**
 * The question on an Activity: asked while it waits, then the Athlete's
 * answer as Your view, apart from what was measured, and any answer that
 * arrived after it closed.
 */
export function QuestionOnActivity({
  activity,
  today,
}: {
  readonly activity: ActivityRow
  readonly today: Date
}) {
  const [changing, change] = useActionState(choose<boolean>, false)
  const closed = useLiveQuery(readClosedAnswers, OUTBOX_TABLES).filter(
    ({ activityId }) => activityId === activity.id
  )
  const day = dayOf(today)
  const { question } = activity
  const notices = closed.map(({ id }) => <ClosedAnswer key={id} id={id} />)
  if (question === null) return notices.length === 0 ? null : <>{notices}</>
  const asking =
    question.answer === null
      ? isOpen(question, day)
      : changing && isOpen(question, day)
  return (
    <>
      {notices}
      {asking ? (
        <QuestionCard
          activity={activity}
          question={question}
          today={day}
          from="Activity"
          onAnswer={() => startTransition(() => change(false))}
        />
      ) : question.answer === null ? (
        notices.length === 0 ? (
          <Unanswered expiresOn={question.expiresOn} />
        ) : null
      ) : (
        <YourView
          activity={activity}
          question={question}
          answer={question.answer}
          today={day}
          onChange={() => startTransition(() => change(true))}
        />
      )}
    </>
  )
}

type Kept = { readonly id: string; readonly changing: boolean } | undefined
const keep = (_: Kept, next: Kept): Kept => next

/**
 * Home's question: the newest one waiting. One answered here folds to what
 * was said, so the answer is seen to land, until another question waits.
 */
export function HomeQuestion({
  activities: rows,
  today,
}: {
  readonly activities: readonly ActivityRow[]
  readonly today: Date
}) {
  const [kept, setKept] = useActionState(keep, undefined)
  const day = dayOf(today)
  const held = rows.find(({ id }) => id === kept?.id)
  const open =
    held !== undefined && isOpen(held.question, day) ? held : undefined
  const waiting = newestWaiting(rows, day)
  const hold = (id: string, changing: boolean) =>
    startTransition(() => setKept({ id, changing }))
  const asking = open !== undefined && kept?.changing === true ? open : waiting
  if (asking?.question != null)
    return (
      <QuestionCard
        activity={asking}
        question={asking.question}
        today={day}
        from="Home"
        onAnswer={() => hold(asking.id, false)}
      />
    )
  const answer = open?.question?.answer
  if (open === undefined || answer == null) return null
  return (
    <Answered
      activity={open}
      answer={answer}
      onChange={() => hold(open.id, true)}
    />
  )
}
