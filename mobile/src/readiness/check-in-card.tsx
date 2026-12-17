import type { CheckInAnswer } from '@repo/contracts'
import { router } from 'expo-router'
import {
  type ComponentRef,
  type ReactNode,
  startTransition,
  useActionState,
  useCallback,
} from 'react'
import { AccessibilityInfo, findNodeHandle, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { saveChange } from '@/outbox/send'
import { retellCheckIn, updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { fadeIn, settleIn, useReduceMotion } from '@/ui/motion'
import { useSavedConfirmation } from '@/ui/saved'
import { Text } from '@/ui/text'

import {
  ANSWER_SENDING_TABLES,
  askedOf,
  CHECK_IN_QUESTIONS,
  CHECK_IN_TABLES,
  checkInToday,
  type CheckInRow,
  isWaiting,
  readAnswerSending,
  readCheckIn,
  savedWords,
  whyAsked,
} from './check-in'
import type { Question } from './describe'

/**
 * Answers one question in one tap, saved as a Command so it shows at once,
 * with or without signal. Soreness that hurts opens Something hurts, tied
 * to this Check-in, so pain is asked the same way everywhere.
 */
const useAnswer = (day: string) => {
  const db = useDatabase()
  const { confirm, mark } = useSavedConfirmation()
  const answer = (question: Question, value: CheckInAnswer) => {
    if (value === 'it-hurts') {
      router.push({ pathname: '/pain', params: { from: 'Home', checkIn: day } })
      return
    }
    saveChange(db, {
      name: 'recordCheckIn',
      payload: { day, answers: [{ question, answer: value }] },
    })
    confirm()
    retellCheckIn(db)
    void updateNow(db)
  }
  return { answer, mark }
}

/** The questions, each a row of answers against how the Athlete usually feels; it saves nothing itself. */
export function CheckInQuestions({
  checkIn,
  onAnswer,
  mark,
  onDone,
}: {
  readonly checkIn: CheckInRow
  readonly onAnswer: (question: Question, value: CheckInAnswer) => void
  /** The brief Saved check beside the heading, once an answer saves. */
  readonly mark?: ReactNode
  /** Shown while changing more than one answer, to fold the card. */
  readonly onDone?: () => void
}) {
  const still = useReduceMotion()
  const asked = askedOf(checkIn)
  return (
    <Animated.View testID="check-in" style={fadeIn(still)} className="gap-4">
      <View className="gap-1">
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
                Check-in
              </Text>
              {mark}
            </View>
          )}
        </Stacking>
        <Text>{whyAsked(checkIn)}</Text>
      </View>
      {asked.map(({ question, answer: given }) => {
        const { asked: words, choices } = CHECK_IN_QUESTIONS[question]
        return (
          <View key={question} accessibilityRole="radiogroup" className="gap-2">
            <Text className="font-semibold">{words}</Text>
            <ChoiceGrid
              items={choices}
              columns={choices.length}
              keyOf={({ value }) => value}
              render={({ value, label }) => (
                <Choice
                  kind="radio"
                  testID={`check-in-${question}-${value}`}
                  label={label}
                  accessibilityLabel={
                    value === 'it-hurts'
                      ? `${label}, opens Something hurts`
                      : label
                  }
                  selected={given === value}
                  onPress={() => onAnswer(question, value)}
                />
              )}
            />
          </View>
        )
      })}
      <Text variant="caption">
        Against how you usually feel. One tap saves each answer.
      </Text>
      {onDone === undefined ? null : (
        <View className="items-start">
          <Button
            testID="check-in-done"
            variant="plain"
            label="Done"
            onPress={onDone}
          />
        </View>
      )}
    </Animated.View>
  )
}

/** Once every question is answered: what was said, folded, with the way to change it. */
export function CheckInAnswered({
  checkIn,
  sending,
  onChange,
  focus,
}: {
  readonly checkIn: CheckInRow
  /** True while an answer has not yet come back from TrainWise. */
  readonly sending: boolean
  readonly onChange: () => void
  /** True when the Athlete's own answer just folded it, so VoiceOver moves to what they said. */
  readonly focus?: boolean
}) {
  const still = useReduceMotion()
  const said = savedWords(checkIn)
  // Kept the same across renders, so focus moves once, as the card folds.
  const focusOn = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      const tag = node === null || !focus ? null : findNodeHandle(node)
      if (tag !== null && tag !== undefined)
        AccessibilityInfo.setAccessibilityFocus(tag)
    },
    [focus]
  )
  return (
    <View testID="check-in-answered" className="items-start gap-1">
      <View
        ref={focusOn}
        accessible
        accessibilityLabel={`Check-in. ${said.replace(/\.$/, '')}`}
        className="flex-row items-start gap-2"
      >
        {/* On the first line, so the tick stays beside "Saved" when the words wrap at the larger text sizes. */}
        <Animated.View style={settleIn(still)}>
          <Icon
            name="check"
            size={20}
            line="body"
            colorClassName="accent-positive"
          />
        </Animated.View>
        <Text className="flex-1 font-medium">{said}</Text>
      </View>
      <Text variant="caption">
        {sending
          ? 'Today’s Readiness takes it in once TrainWise has your answer.'
          : 'Today’s Readiness above takes in what you said.'}
      </Text>
      <Button
        testID="change-check-in"
        variant="plain"
        label="Change"
        hint="Asks the Check-in again"
        onPress={onChange}
      />
    </View>
  )
}

// The answers when Change was tapped, so a single question folds once its answer changes, as soreness that hurts does once its pain is sent.
type Changing = string | null
const choose = (_: Changing, next: Changing): Changing => next
const answersKey = (checkIn: CheckInRow) => JSON.stringify(askedOf(checkIn))

/**
 * Today's Check-in: asked while a question
 * waits, then folded to what was said, with Change. Answers count in
 * Readiness only once TrainWise has worked it out again.
 */
export function HomeCheckIn({ checkIn }: { readonly checkIn: CheckInRow }) {
  const [changing, change] = useActionState(choose, null)
  const [answeredHere, answering] = useActionState(() => true, false)
  const sending = useLiveQuery(readAnswerSending, ANSWER_SENDING_TABLES)
  const { answer, mark } = useAnswer(checkIn.day)
  const fold = () => startTransition(() => change(null))
  const asked = askedOf(checkIn)
  const single = asked.length === 1
  const open =
    changing !== null && (!single || answersKey(checkIn) === changing)
  if (isWaiting(checkIn) || open)
    return (
      <CheckInQuestions
        checkIn={checkIn}
        mark={mark}
        onAnswer={(question, value) => {
          startTransition(answering)
          // The same answer again sends nothing, and never files a second Pain Report.
          if (
            asked.some(
              (each) => each.question === question && each.answer === value
            )
          ) {
            if (open && single) fold()
            return
          }
          answer(question, value)
          // Soreness that hurts folds only once its pain is sent, when the answer changes.
          if (open && single && value !== 'it-hurts') fold()
        }}
        onDone={open && !single ? fold : undefined}
      />
    )
  return (
    <CheckInAnswered
      checkIn={checkIn}
      sending={sending}
      focus={answeredHere}
      onChange={() => startTransition(() => change(answersKey(checkIn)))}
    />
  )
}

/** Today's Check-in on Home, in a card of its own, on a day one is asked. */
export function TodayCheckIn({ today }: { readonly today: string }) {
  const checkIn = checkInToday(
    useLiveQuery(readCheckIn, CHECK_IN_TABLES),
    today
  )
  if (checkIn === undefined) return null
  return (
    <Card>
      <HomeCheckIn key={checkIn.day} checkIn={checkIn} />
    </Card>
  )
}
