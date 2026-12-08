import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { saveChange } from '@/outbox/send'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { ChoiceList } from '@/ui/choice-list'
import type { Sport } from '@/ui/sport'
import { Text } from '@/ui/text'

import { type Answer, answerChoices, type Replaceable } from './unmatched'

const choose = <T,>(_: T, next: T): T => next

/**
 * Asks once what an Activity that matched nothing was, and saves the
 * answer as a Command, so it shows at once with or without signal.
 */
export function AnswerForm({
  activityId,
  sport,
  question,
  replaceable,
  answered,
  onDone,
}: {
  readonly activityId: string
  readonly sport: Sport
  readonly question: string
  readonly replaceable:
    | { readonly workout: Replaceable; readonly weekday: string }
    | undefined
  /** The answer already given, when the Athlete is changing it. */
  readonly answered: Answer | undefined
  readonly onDone?: () => void
}) {
  const db = useDatabase()
  const choices = answerChoices(sport, replaceable)
  // Replaced is only offered with a Workout to name.
  const offered = (answer: Answer | undefined) =>
    answer === 'replaced' && replaceable === undefined ? undefined : answer
  const [picked, pick] = useActionState(
    choose<Answer | undefined>,
    offered(answered)
  )
  const [tried, tryToSave] = useActionState(choose<boolean>, false)

  const save = () => {
    const answer = offered(picked)
    if (answer === undefined) {
      startTransition(() => tryToSave(true))
      return
    }
    saveChange(db, {
      name: 'explainActivity',
      payload:
        answer === 'replaced'
          ? {
              activityId,
              answer,
              workoutId: replaceable?.workout.id ?? '',
            }
          : { activityId, answer },
    })
    // An Update sends first, then brings how it compared with the Workout.
    void updateNow(db)
    onDone?.()
  }

  return (
    <View testID="answer-form" className="gap-4">
      <Text>{question}</Text>
      <ChoiceList
        label="What was it?"
        choices={choices.map((choice) => ({
          ...choice,
          testID: `answer-${choice.value}`,
        }))}
        value={picked}
        onChange={(next) => startTransition(() => pick(next))}
        problem={
          tried && picked === undefined ? 'Choose what it was.' : undefined
        }
      />
      <View className="gap-1 rounded-2xl bg-surface p-4">
        <Text className="font-semibold">Either way it counts</Text>
        <Text variant="caption">
          Its load is in your Fatigue already. Your answer tells TrainWise how to
          read it against your plan.
        </Text>
      </View>
      <View className="gap-2">
        <Button testID="save-answer" label="Save" onPress={save} />
        <Text variant="caption">
          Activities that match a workout are filed without asking.
        </Text>
      </View>
    </View>
  )
}
