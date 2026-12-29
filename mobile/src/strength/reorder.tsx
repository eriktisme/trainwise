import type { ExerciseEdit, PlannedExercise } from '@repo/contracts'
import type { EditedExercise } from '@repo/strength'
import { router } from 'expo-router'
import { startTransition, useActionState, useRef } from 'react'
import { View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { exerciseRows } from '@/plan/workout'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { dropIndex, moved, plannedOrder } from './sheet'

function DragRow({
  name,
  sets,
  at,
  count,
  onMove,
  onHeight,
  heights,
}: {
  readonly name: string
  readonly sets: string
  readonly at: number
  readonly count: number
  readonly onMove: (from: number, to: number) => void
  readonly onHeight: (at: number, height: number) => void
  readonly heights: () => readonly number[]
}) {
  const offset = useSharedValue(0)
  const lifted = useSharedValue(0)
  const drag = usePanGesture({
    runOnJS: true,
    onActivate: () => {
      lifted.value = 1
    },
    onUpdate: (event) => {
      offset.value = event.translationY
    },
    onDeactivate: (event) => {
      const to = dropIndex(heights(), at, event.translationY)
      offset.value = 0
      lifted.value = 0
      if (to !== at) onMove(at, to)
    },
  })
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
    zIndex: lifted.value,
    opacity: lifted.value === 1 ? 0.9 : 1,
  }))
  return (
    <Animated.View
      style={style}
      onLayout={({ nativeEvent }) => onHeight(at, nativeEvent.layout.height)}
      className="bg-background"
    >
      <View
        testID={`reorder-${at}`}
        accessible
        accessibilityLabel={`${name}, ${sets.replace(' × ', ' times ')}, ${at + 1} of ${count}`}
        accessibilityActions={[
          ...(at > 0 ? [{ name: 'up', label: 'Move up' }] : []),
          ...(at < count - 1 ? [{ name: 'down', label: 'Move down' }] : []),
        ]}
        onAccessibilityAction={({ nativeEvent }) =>
          onMove(at, nativeEvent.actionName === 'up' ? at - 1 : at + 1)
        }
        className="min-h-14 flex-row items-center gap-3 border-b border-border py-3"
      >
        <Text variant="caption" className="w-6 font-semibold">
          {String(at + 1)}
        </Text>
        <Text className="flex-1 font-medium">{name}</Text>
        <Text className="font-semibold tabular-nums">{sets}</Text>
        <GestureDetector gesture={drag}>
          <View
            testID={`reorder-${at}-handle`}
            className="min-h-11 min-w-11 items-center justify-center"
          >
            <Icon name="grip" size={20} colorClassName="accent-muted" />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  )
}

/**
 * A strength Workout's exercises to put in another order, by dragging each
 * by its handle; on its own screen, so a scroll mid-session never moves one.
 * Sets and reps stay as they are, and Done applies the order.
 */
export function Reorder({
  workoutId,
  planned,
  edits,
  edited,
}: {
  readonly workoutId: string
  readonly planned: readonly PlannedExercise[]
  readonly edits: readonly ExerciseEdit[]
  readonly edited: readonly EditedExercise[]
}) {
  const db = useDatabase()
  const [order, setOrder] = useActionState(
    (_: readonly number[], next: readonly number[]) => next,
    edits.map((_, i) => i)
  )
  const heights = useRef<number[]>([])
  const rows = exerciseRows(
    order.flatMap((i) => {
      const one = edited[i]
      return one === undefined
        ? []
        : [
            {
              exercise: one.exercise.exercise,
              name: one.exercise.name,
              sets: one.exercise.sets,
              reps: one.exercise.set.reps,
              seconds: one.exercise.set.seconds,
              eachSide: one.exercise.eachSide,
              restSeconds: one.exercise.restSeconds,
              kilograms: null,
              repsInReserve: null,
            },
          ]
    })
  )
  const move = (from: number, to: number) =>
    startTransition(() => setOrder(moved(order, from, to)))
  const done = () =>
    startChange(db, (write) => {
      write({
        name: 'changeWorkoutExercises',
        payload: {
          workoutId,
          exercises: order.flatMap((i) => edits[i] ?? []),
        },
      })
      router.back()
    })
  return (
    <View className="gap-4">
      <Text>
        Drag an exercise to where you want it. Sets and reps stay as they are.
      </Text>
      <View>
        {rows.map((row, at) => (
          <DragRow
            key={String(order[at])}
            name={row.name}
            sets={row.sets}
            at={at}
            count={rows.length}
            onMove={move}
            onHeight={(i, height) => {
              heights.current[i] = height
            }}
            heights={() => heights.current}
          />
        ))}
      </View>
      <Button
        testID="reorder-planned"
        variant="plain"
        label="Put back in planned order"
        onPress={() =>
          startTransition(() => setOrder(plannedOrder(planned, edits)))
        }
      />
      <Button testID="reorder-done" label="Done" onPress={done} />
    </View>
  )
}
