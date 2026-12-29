import {
  closeMatches,
  type CloseMatch,
  cueOf,
  REPS_IN_RESERVE,
} from '@repo/strength'
import { useNetworkState } from 'expo-network'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { exerciseRows } from '@/plan/workout'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stepper } from '@/ui/stepper'
import { Text } from '@/ui/text'

import { editsOf, listedOf } from './changes'
import { MarkToggles } from './mark-toggles'
import { EXERCISE_MARK_TABLES, hevyIdOfKey, readMarkState } from './marks'
import { baseOfExercises } from './overlay'
import { EXERCISE_CHANGE_TABLES, factsOf, readChangeState } from './rows'
import { exerciseSheet, type SetsAndEach, swapped } from './sheet'

const close = () => {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

// A small phone fits two close matches above the fold, a large one three.
const SMALL_PHONE = 360

/** "3 × 8" or "3 × 40 s" for a swap's sizing. */
const sizing = ({ sized }: CloseMatch) =>
  sized.set.reps === null
    ? `${sized.sets} × ${sized.set.seconds}\u00a0s`
    : `${sized.sets} × ${sized.set.reps}`

/** One exercise of the Exercise List to swap in, at once on a tap. */
export function SwapRow({
  match,
  onPress,
  testID,
}: {
  readonly match: CloseMatch
  readonly onPress: () => void
  readonly testID?: string
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Swap for ${match.listed.title}, ${sizing(match).replace(' × ', ' times ')}`}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-3 border-b border-sheet-border py-3 active:opacity-70"
    >
      <Text className="flex-1 font-medium">{match.listed.title}</Text>
      <Text className="tabular-nums">{sizing(match)}</Text>
    </Pressable>
  )
}

/**
 * One exercise of a strength Workout in a sheet: its sets and reps within
 * the range TrainWise sets, the session's load as they change, and swaps
 * from the Athlete's Exercise List. A change applies on the phone at once
 * and reaches Hevy once there is signal.
 */
export function ExerciseSheet({
  workoutId,
  at,
}: {
  readonly workoutId: string
  readonly at: number
}) {
  const db = useDatabase()
  const state = useLiveQuery(readChangeState, EXERCISE_CHANGE_TABLES)
  const marks = useLiveQuery(readMarkState, EXERCISE_MARK_TABLES)
  const network = useNetworkState()
  const { width, height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const [draft, setDraft] = useActionState(
    (_: SetsAndEach | undefined, next: SetsAndEach) => next,
    undefined
  )
  const facts = factsOf(state, workoutId)
  const change = state.changes.find((each) => each.workoutId === workoutId)
  const edits =
    facts === undefined
      ? []
      : editsOf(
          facts.planned,
          change !== undefined && change.base === baseOfExercises(facts.planned)
            ? change
            : undefined
        )
  const sheet =
    facts === undefined ? undefined : exerciseSheet(facts, edits, at, draft)

  if (facts === undefined || sheet === undefined)
    return (
      <View testID="exercise-gone" className="gap-4 bg-sheet px-4 pt-6 pb-4">
        <Text variant="heading">This exercise has moved on</Text>
        <Text>
          Your plan changed this workout since you opened it, so there is
          nothing to change here.
        </Text>
        <Button label="Done" onPress={close} />
      </View>
    )

  const { exercise, range } = sheet
  const asked = draft ?? sheet.now
  const hold = exercise.set.reps === null
  const step = (by: Partial<SetsAndEach>) =>
    startChange(
      db,
      () =>
        startTransition(() =>
          setDraft({
            sets: asked.sets + (by.sets ?? 0),
            each: asked.each + (by.each ?? 0),
          })
        ),
      'sheet'
    )
  const shown = exerciseRows([
    {
      exercise: exercise.exercise,
      name: exercise.name,
      sets: exercise.sets,
      reps: exercise.set.reps,
      seconds: exercise.set.seconds,
      eachSide: exercise.eachSide,
      restSeconds: exercise.restSeconds,
      kilograms: null,
      repsInReserve: exercise.weighted ? REPS_IN_RESERVE : null,
    },
  ])[0]
  const how = [shown?.load ?? null, shown?.rest ?? null]
    .filter((part) => part !== null)
    .join('\u00a0· ')
  const cue = cueOf(
    {
      ...exercise,
      set: hold ? exercise.set : { reps: asked.each, seconds: null },
    },
    facts.minutes
  )
  const save = (exercises: ReturnType<typeof swapped>) =>
    startChange(
      db,
      (write) => {
        write({
          name: 'changeWorkoutExercises',
          payload: { workoutId, exercises },
        })
        close()
      },
      'sheet'
    )
  const matches =
    state.list === undefined
      ? []
      : closeMatches(
          state.list.exercises.map(listedOf),
          exercise,
          facts.minutes,
          {
            gymAccess: facts.context.gymAccess,
            inWorkout: editsOf(facts.planned, undefined).map(
              ({ from }) => from
            ),
          },
          width < SMALL_PHONE ? 2 : 3
        )
  const hevyId = hevyIdOfKey(exercise.exercise)
  const listed =
    hevyId === undefined
      ? undefined
      : state.list?.exercises.find(({ id }) => id === hevyId)
  const offline = network.isInternetReachable === false

  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls.
    <ScrollView
      testID="exercise-sheet"
      style={{ maxHeight: height - top }}
      contentContainerClassName="gap-5 bg-sheet px-4 pt-6 pb-4"
    >
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          {exercise.name}
        </Text>
        {how === '' ? null : (
          <Text variant="caption">
            {how.charAt(0).toUpperCase() + how.slice(1)}
          </Text>
        )}
        {cue === null ? null : (
          <Text testID="exercise-cue" variant="caption">
            {cue}
          </Text>
        )}
      </View>
      {offline ? (
        <View testID="exercise-offline" className="flex-row items-start gap-2">
          <Icon
            name="offline"
            size={16}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            No connection. Changes apply now and go to Hevy once you have one.
          </Text>
        </View>
      ) : null}
      <View className="gap-1">
        <Stepper
          testID="exercise-sets"
          label="Sets"
          value={String(asked.sets)}
          canDecrease={sheet.canFewerSets}
          canIncrease={sheet.canMoreSets}
          onDecrease={() => step({ sets: -1 })}
          onIncrease={() => step({ sets: 1 })}
        />
        <Text variant="caption">{sheet.setsRange}</Text>
      </View>
      <View className="gap-1">
        <Stepper
          testID="exercise-each"
          label={hold ? 'Seconds' : 'Reps'}
          value={hold ? `${asked.each}\u00a0s` : String(asked.each)}
          canDecrease={sheet.canFewerEach}
          canIncrease={sheet.canMoreEach}
          onDecrease={() => step({ each: -range.step })}
          onIncrease={() => step({ each: range.step })}
        />
        <Text variant="caption">{sheet.eachRange}</Text>
      </View>
      <View className="gap-1">
        {sheet.limit === undefined ? null : (
          <Text testID="exercise-limit" variant="caption">
            {sheet.limit}
          </Text>
        )}
        <Text
          testID="exercise-load"
          className="font-medium tabular-nums"
          tone={sheet.overWeek === undefined ? 'foreground' : 'caution'}
        >
          {sheet.load}
        </Text>
        {sheet.changedFrom === undefined ? null : (
          <Text variant="caption">{sheet.changedFrom}</Text>
        )}
      </View>
      {sheet.overWeek === undefined ? null : (
        <View
          testID="exercise-over-week"
          className="flex-row items-start gap-2 rounded-2xl bg-caution-soft p-4"
        >
          <Icon
            name="caution"
            size={18}
            line="body"
            colorClassName="accent-caution"
          />
          <Text className="flex-1">{sheet.overWeek}</Text>
        </View>
      )}
      {sheet.save === undefined ? null : (
        <Button
          testID="exercise-save"
          label={sheet.save.label}
          onPress={() => save(sheet.save?.edits ?? edits)}
        />
      )}
      <View className="gap-1">
        <Text variant="label" accessibilityRole="header">
          Swap for one from your Hevy list
        </Text>
        {state.list === undefined ? (
          <Text testID="exercise-list-reading" variant="caption">
            TrainWise is still reading your Hevy list. Close matches and search
            show once it has.
          </Text>
        ) : matches.length === 0 ? (
          <Text variant="caption">
            Nothing in your Hevy list is close to this one. Search it for
            another.
          </Text>
        ) : (
          <View>
            {matches.map((match, index) => (
              <SwapRow
                key={match.listed.hevyTemplateId}
                testID={`exercise-match-${index}`}
                match={match}
                onPress={() =>
                  save(swapped(edits, at, match.listed.hevyTemplateId))
                }
              />
            ))}
          </View>
        )}
        {state.list === undefined ? null : (
          <Button
            testID="exercise-search"
            variant="plain"
            label="Search your Hevy list"
            onPress={() =>
              startChange(
                db,
                () => {
                  close()
                  router.push(`/exercise-search/${workoutId}/${at}`)
                },
                'sheet'
              )
            }
          />
        )}
      </View>
      {listed === undefined ? null : (
        <View testID="exercise-marks" className="gap-2">
          <Text variant="label" accessibilityRole="header">
            From your next plan on
          </Text>
          <Text variant="caption">
            {`Like ${listed.title} to have it in your strength sessions, or avoid it to never have it planned. Your next draft takes it in.`}
          </Text>
          <MarkToggles
            db={db}
            state={marks}
            hevyTemplateId={listed.id}
            testID="exercise-mark"
          />
        </View>
      )}
    </ScrollView>
  )
}
