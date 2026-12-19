import type { ExerciseMarkKind, ListedExercise } from '@repo/contracts'
import { searchExerciseList, sizedFor } from '@repo/strength'
import { startTransition, useActionState } from 'react'
import { Pressable, View } from 'react-native'

import { Chip } from '@/ui/chip'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'
import { TextField } from '@/ui/text-field'

import { listedOf } from './changes'
import { MarkBadge } from './mark-toggles'

// Enough to choose from on one screen; the words narrow it further.
const MOST_RESULTS = 40

/** Hevy's word for a muscle group or equipment, such as `upper_back`, as a person writes it. */
export const hevyWords = (word: string): string => {
  const spaced = word.replaceAll('_', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

interface Search {
  readonly query: string
  readonly muscleGroup: string | undefined
  readonly equipment: string | undefined
}

const NO_SEARCH: Search = {
  query: '',
  muscleGroup: undefined,
  equipment: undefined,
}

/** Why an exercise of the list cannot go in, or undefined when it can. */
export type WhyNot = (exercise: ListedExercise) => string | undefined

/** Whether a strength session can hold it at all, and with weights only with a gym. */
export const whyNotFor =
  ({
    minutes,
    gymAccess,
    inWorkout,
  }: {
    readonly minutes: number
    readonly gymAccess: boolean
    /** The keys of the exercises the Workout holds now. */
    readonly inWorkout: readonly string[]
  }): WhyNot =>
  (exercise) => {
    const sized = sizedFor(listedOf(exercise), minutes)
    if (sized === null)
      return 'Cardio or counted in distance, so not for a strength workout'
    if (sized.weighted && !gymAccess)
      return 'Takes weights, and your settings say you have no gym'
    if (inWorkout.includes(sized.exercise)) return 'Already in this workout'
    return undefined
  }

function Filter({
  label,
  options,
  chosen,
  onChoose,
  testID,
}: {
  readonly label: string
  readonly options: readonly string[]
  readonly chosen: string | undefined
  readonly onChoose: (option: string | undefined) => void
  readonly testID: string
}) {
  return (
    <View className="gap-2">
      <Text variant="label">{label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => (
          <Chip
            key={option}
            testID={`${testID}-${option}`}
            label={hevyWords(option)}
            selected={chosen === option}
            onPress={() => onChoose(chosen === option ? undefined : option)}
          />
        ))}
      </View>
    </View>
  )
}

const distinct = (values: readonly string[]): string[] => {
  const kept = [...new Set(values)]
  kept.sort()
  return kept
}

/**
 * The Athlete's Exercise List from Hevy, searched by words of a name, spelt
 * roughly, and narrowed by muscle group and equipment, custom exercises
 * included. What cannot go in shows, with why, rather than hiding.
 */
export function ExerciseSearch({
  list,
  whyNot,
  onChoose,
  marks,
}: {
  readonly list: readonly ListedExercise[]
  readonly whyNot: WhyNot
  readonly onChoose: (exercise: ListedExercise) => void
  /** The Athlete's marks by Hevy ID, each shown after its result's name. */
  readonly marks?: ReadonlyMap<string, ExerciseMarkKind>
}) {
  const [search, setSearch] = useActionState(
    (_: Search, next: Search) => next,
    NO_SEARCH
  )
  const change = (next: Partial<Search>) =>
    startTransition(() => setSearch({ ...search, ...next }))
  const results = searchExerciseList(
    list,
    {
      query: search.query,
      ...(search.muscleGroup === undefined
        ? {}
        : { muscleGroup: search.muscleGroup }),
      ...(search.equipment === undefined
        ? {}
        : { equipment: search.equipment }),
    },
    MOST_RESULTS
  )
  const filtered =
    search.muscleGroup !== undefined || search.equipment !== undefined

  return (
    <View className="gap-5">
      <TextField
        testID="exercise-search-field"
        label="Search your Hevy list"
        defaultValue={search.query}
        placeholder="e.g. goblet squat"
        onChangeText={(query) => change({ query })}
      />
      <Filter
        testID="exercise-muscle"
        label="Muscle group"
        options={distinct(
          list.map(({ primaryMuscleGroup }) => primaryMuscleGroup)
        )}
        chosen={search.muscleGroup}
        onChoose={(muscleGroup) => change({ muscleGroup })}
      />
      <Filter
        testID="exercise-equipment"
        label="Equipment"
        options={distinct(list.map(({ equipment }) => equipment))}
        chosen={search.equipment}
        onChoose={(equipment) => change({ equipment })}
      />
      {results.length === 0 ? (
        <View testID="exercise-search-none" className="gap-2">
          <Text>Nothing in your Hevy list matches.</Text>
          {filtered ? (
            <Button
              testID="exercise-search-clear"
              variant="plain"
              label="Clear the filters"
              onPress={() =>
                change({ muscleGroup: undefined, equipment: undefined })
              }
            />
          ) : null}
        </View>
      ) : (
        <View testID="exercise-results">
          {results.map((exercise, index) => {
            const why = whyNot(exercise)
            const detail = [
              hevyWords(exercise.primaryMuscleGroup),
              hevyWords(exercise.equipment),
              ...(exercise.isCustom ? ['Custom'] : []),
            ].join('\u00a0· ')
            return (
              <Pressable
                key={exercise.id}
                testID={`exercise-result-${index}`}
                accessibilityRole="button"
                accessibilityLabel={[exercise.title, detail, why]
                  .filter((part) => part !== undefined)
                  .join(', ')}
                accessibilityState={{ disabled: why !== undefined }}
                disabled={why !== undefined}
                onPress={() => onChoose(exercise)}
                className="min-h-11 flex-row items-center gap-3 border-b border-border py-3 active:opacity-70"
              >
                <View className="flex-1 gap-0.5">
                  <Text
                    className="font-medium"
                    tone={why === undefined ? 'foreground' : 'muted'}
                  >
                    {exercise.title}
                  </Text>
                  <Text variant="caption">{why ?? detail}</Text>
                </View>
                {marks?.get(exercise.id) === undefined ? null : (
                  <MarkBadge mark={marks.get(exercise.id) ?? 'like'} />
                )}
              </Pressable>
            )
          })}
        </View>
      )}
    </View>
  )
}
