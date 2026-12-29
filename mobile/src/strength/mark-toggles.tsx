import type { ExerciseMarkKind } from '@repo/contracts'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { startChange, type Write } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { Button } from '@/ui/button'
import { Chip } from '@/ui/chip'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { markOf, markRefusal, type MarkState } from './marks'

/** Marks an exercise, or takes the mark off when it has this one already, or says why TrainWise would not keep it. */
export const toggleMark = (
  write: Write,
  state: MarkState,
  hevyTemplateId: string,
  mark: ExerciseMarkKind
): string | undefined => {
  const payload = {
    hevyTemplateId,
    mark: markOf(state, hevyTemplateId) === mark ? null : mark,
  }
  const refusal = markRefusal(state, payload)
  if (refusal === undefined) write({ name: 'markExercise', payload })
  return refusal
}

/**
 * Like and Avoid for one exercise of the Exercise List, one or the other:
 * TrainWise puts what the Athlete likes in their strength sessions and never
 * plans what they avoid, from their next plan on.
 */
export function MarkToggles({
  db,
  state,
  hevyTemplateId,
  testID,
}: {
  readonly db: Database
  readonly state: MarkState
  readonly hevyTemplateId: string
  readonly testID: string
}) {
  const [refusal, say] = useActionState(
    (_: string | undefined, next: string | undefined) => next,
    undefined
  )
  const mark = markOf(state, hevyTemplateId)
  const toggle = (kind: ExerciseMarkKind) =>
    startChange(
      db,
      (write) =>
        startTransition(() =>
          say(toggleMark(write, state, hevyTemplateId, kind))
        ),
      'sheet'
    )
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        <Chip
          testID={`${testID}-like`}
          label="Like"
          selected={mark === 'like'}
          onPress={() => toggle('like')}
        />
        <Chip
          testID={`${testID}-avoid`}
          label="Avoid"
          selected={mark === 'avoid'}
          onPress={() => toggle('avoid')}
        />
      </View>
      {refusal === undefined ? null : (
        <Text testID={`${testID}-refused`} variant="caption" tone="caution">
          {refusal}
        </Text>
      )}
    </View>
  )
}

/** A liked or avoided exercise's mark after its name, as a search result shows it. */
export function MarkBadge({ mark }: { readonly mark: ExerciseMarkKind }) {
  return (
    <View
      accessible
      accessibilityLabel={mark === 'like' ? 'You like it' : 'You avoid it'}
      className="flex-row items-center gap-1"
    >
      <Icon
        name={mark === 'like' ? 'heart' : 'avoid'}
        size={16}
        colorClassName={mark === 'like' ? 'accent-accent' : 'accent-muted'}
      />
      <Text variant="caption">{mark === 'like' ? 'Liked' : 'Avoided'}</Text>
    </View>
  )
}

/** After a swap, whether the Athlete wants the exercise they swapped in from now on, or only in this Workout. */
export function LikeSwapCard({
  title,
  onLike,
  onJustToday,
}: {
  readonly title: string
  readonly onLike: () => void
  readonly onJustToday: () => void
}) {
  return (
    <View
      testID="like-swap"
      className="mt-3 gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <Text className="font-medium">{`Want ${title} in your plan from now on?`}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Button
          testID="like-swap-like"
          variant="outline"
          label="Like it"
          onPress={onLike}
        />
        <Button
          testID="like-swap-today"
          variant="plain"
          label="Just today"
          onPress={onJustToday}
        />
      </View>
    </View>
  )
}
