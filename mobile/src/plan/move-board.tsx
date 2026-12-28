import { router } from 'expo-router'
import { type ReactNode, useSyncExternalStore } from 'react'
import { ActionSheetIOS, Platform, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  makeMutable,
  useAnimatedStyle,
} from 'react-native-reanimated'

import { planStays } from '@/subscription/entitlement'
import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/time-off/today'
import { Button } from '@/ui/button'
import { crossed, lifted, refused } from '@/ui/haptics'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'
import { formatWeekday } from '@/format/format'
import { ACTIVITY_TABLES, readDone } from '@/activities/rows'
import { dateOf } from './days'

import { applyHandChoice, moveBack } from './apply-hand'
import { MOVE_TABLES, moveFactsOf, readMoveState } from './hand-change'
import { type DayRow, lower, type MoveView, moveView } from './move'

/*
 * Holding a Workout on Home's Next list or in the Week lifts it, and
 * dragging it opens the list out to every day from today to the end of
 * next week, each allowed day bright and each refused one dimmed with why,
 * from the days the last Update checked. Dropping it applies at once, with
 * Undo; a day that has a Workout asks to swap them or keep both. Held
 * without dragging, it offers the same menu as the sheet. At the
 * accessibility text sizes the hold opens the sheet instead, as fourteen
 * days of large words do not fit one screen.
 */

interface Holding {
  readonly workoutId: string
  /** The day under the finger. */
  readonly over: string | undefined
  /** A day with a Workout it was dropped on, asking to swap or keep both. */
  readonly asking: string | undefined
}

let holding: Holding | undefined
const listeners = new Set<() => void>()
const set = (next: Holding | undefined) => {
  holding = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Where the finger is, which the lifted Workout follows on the UI thread.
const fingerY = makeMutable(0)
// Each day's place in the list, top and bottom, against the window.
let listTop = 0
const rowPlaces = new Map<string, { top: number; bottom: number }>()
const dayAt = (y: number) =>
  [...rowPlaces].find(
    ([, { top, bottom }]) => y >= listTop + top && y < listTop + bottom
  )?.[0]

const useMoveView = (workoutId: string | undefined): MoveView | undefined => {
  const state = useLiveQuery(readMoveState, MOVE_TABLES)
  const done = useLiveQuery(readDone, ACTIVITY_TABLES)
  const today = useToday()
  if (workoutId === undefined) return undefined
  const facts = moveFactsOf(
    state,
    workoutId,
    today,
    new Set(done.flatMap(({ workoutId: id }) => id ?? []))
  )
  return facts === undefined ? undefined : moveView(facts)
}

const workoutOf = (db: Database, workoutId: string) =>
  readMoveState(db)
    .shown?.phases.flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
    .find((each) => each.id === workoutId)

/** Applies a day's move, its swap or its share, or moves the Workout back. */
const applyRow = (db: Database, row: DayRow, choice: 'move' | 'swap'): void => {
  const action = choice === 'swap' ? row.swaps[0] : row.move
  if (action === undefined) return
  const workout = workoutOf(db, action.choice.workoutId)
  if (workout === undefined) return
  if (row.state === 'back') {
    moveBack(db, row.undo ?? null, action.choice, workout)
    return
  }
  const other =
    choice === 'swap'
      ? workoutOf(db, action.choice.swapWith ?? '')
      : row.holds[0]?.id === undefined
        ? undefined
        : workoutOf(db, row.holds[0].id)
  applyHandChoice(db, action.choice, workout, other)
}

/** What a drop on a day does: applies it, asks to swap or keep both, or puts the Workout back. */
const drop = (db: Database, view: MoveView, day: string | undefined) => {
  const row = view.days.find((each) => each.day === day)
  if (row === undefined || row.state === 'from') {
    set(undefined)
    return
  }
  if (row.state === 'refused' || row.state === 'waiting') {
    refused()
    set(undefined)
    return
  }
  if (row.state === 'allowed' && row.holds.length > 0) {
    set({ workoutId: view.workoutId, over: row.day, asking: row.day })
    return
  }
  set(undefined)
  applyRow(db, row, 'move')
}

const openSheet = (workoutId: string, from: string) =>
  router.push({
    pathname: '/move-workout/[id]',
    params: { id: workoutId, from },
  })

/** The menu a hold without a drag opens: shorten, make easier, or the sheet of days. */
const openMenu = (
  db: Database,
  view: MoveView,
  workoutId: string,
  from: string
) => {
  const items = [
    ...(view.shorten === undefined
      ? []
      : [{ label: 'Shorten it', run: () => applyAction(db, view.shorten) }]),
    ...(view.ease === undefined
      ? []
      : [{ label: 'Make it easier', run: () => applyAction(db, view.ease) }]),
    { label: 'Move to another day', run: () => openSheet(workoutId, from) },
  ]
  if (Platform.OS !== 'ios') {
    openSheet(workoutId, from)
    return
  }
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: view.title,
      options: [...items.map(({ label }) => label), 'Cancel'],
      cancelButtonIndex: items.length,
    },
    (index) => items[index]?.run()
  )
}

const applyAction = (db: Database, action: MoveView['shorten']) => {
  if (action === undefined) return
  const workout = workoutOf(db, action.choice.workoutId)
  if (workout !== undefined)
    applyHandChoice(db, action.choice, workout, undefined)
}

// The Workout a finger holds now, or that its finger has just lifted from it.
const RELEASED = 'released'
let held: string | undefined

// How far a held finger moves before the hold turns into a drag.
const DRAG_AFTER = 8

/**
 * A Workout's row that a hold lifts to drag to another day, or opens its
 * menu; a tap still opens the Workout. VoiceOver offers the sheet as an
 * action instead.
 */
export function Movable(props: {
  readonly workoutId: string
  /** The screen it is on, which the sheet's link back names. */
  readonly from: string
  readonly children: ReactNode
}) {
  return <Stacking>{(large) => <Held {...props} large={large} />}</Stacking>
}

function Held({
  workoutId,
  from,
  large,
  children,
}: {
  readonly workoutId: string
  readonly from: string
  /** At the accessibility text sizes, where the hold opens the sheet. */
  readonly large: boolean
  readonly children: ReactNode
}) {
  const db = useDatabase()
  const view = useMoveView(workoutId)
  const movable =
    view !== undefined &&
    (view.state === 'open' || view.days.some(({ state }) => state === 'back'))
  const pan = usePanGesture({
    enabled:
      view !== undefined && view.state !== 'gone' && view.state !== 'later',
    activateAfterLongPress: 400,
    runOnJS: true,
    // A new touch; whatever an earlier one left is over.
    onBegin: () => {
      held = undefined
    },
    onUpdate: (event) => {
      // An update that reaches the screen after the finger lifted would open the list again.
      if (held === RELEASED || large || !movable || view === undefined) return
      if (planStays(db)) return
      if (held !== workoutId) {
        held = workoutId
        lifted()
      }
      fingerY.value = event.absoluteY
      const dragged =
        Math.hypot(event.translationX, event.translationY) > DRAG_AFTER
      if (holding === undefined && dragged)
        set({ workoutId, over: undefined, asking: undefined })
      if (holding === undefined) return
      const over = dayAt(event.absoluteY)
      if (over !== holding.over) {
        if (over !== undefined) crossed()
        set({ ...holding, over })
      }
    },
    onDeactivate: (event) => {
      held = RELEASED
      if (view === undefined) return
      // Before the row lifts, so nothing looks moved.
      if (planStays(db)) {
        if (!event.canceled) startChange(db, () => {})
        return
      }
      if (large) {
        openSheet(workoutId, from)
        return
      }
      // Allowed days from an earlier day, or a change that could affect it, leave nothing to drag to.
      if (!movable) {
        refused()
        return
      }
      // Read from the gesture itself, as its last update may reach the screen after it ends.
      const dragged =
        Math.hypot(event.translationX, event.translationY) > DRAG_AFTER
      if (dragged) {
        drop(db, view, dayAt(event.absoluteY))
        return
      }
      set(undefined)
      if (!event.canceled) openMenu(db, view, workoutId, from)
    },
  })
  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityActions={
          view === undefined || view.state === 'gone' || view.state === 'later'
            ? undefined
            : [{ name: 'move', label: 'Move or change' }]
        }
        onAccessibilityAction={() =>
          startChange(db, () => openSheet(workoutId, from))
        }
      >
        {children}
      </View>
    </GestureDetector>
  )
}

const ROW_TONES: Readonly<Record<DayRow['state'], string>> = {
  from: 'border border-dashed border-accent',
  back: '',
  allowed: '',
  refused: 'opacity-40',
  waiting: 'opacity-40',
}

function BoardRow({
  row,
  over,
  title,
}: {
  readonly row: DayRow
  readonly over: boolean
  /** The lifted Workout's, for the day it is lifted from. */
  readonly title: string
}) {
  const bright = row.state === 'allowed' || row.state === 'back'
  return (
    <View
      className={`min-h-9 flex-1 flex-row items-center gap-3 rounded-lg px-2 ${ROW_TONES[row.state]} ${over && bright ? 'bg-accent-soft' : ''}`}
    >
      <View className="w-14 flex-row items-baseline gap-1">
        <Text className="font-semibold">{row.weekday}</Text>
        <Text variant="caption">{row.date}</Text>
      </View>
      <View className="flex-1">
        <Text numberOfLines={1} className="text-md">
          {row.holds.length === 0
            ? row.state === 'from'
              ? title
              : 'Nothing planned'
            : row.holds.map(({ line }) => line).join(' · ')}
        </Text>
        {row.line === undefined ? null : (
          <Text
            variant="caption"
            numberOfLines={1}
            tone={
              row.state === 'allowed' || row.state === 'back'
                ? 'accent'
                : 'muted'
            }
          >
            {row.line}
          </Text>
        )}
      </View>
    </View>
  )
}

/** The days a lifted Workout may go to, over the whole screen while it is dragged. */
export function MoveBoard() {
  const db = useDatabase()
  const now = useSyncExternalStore(subscribe, () => holding)
  const view = useMoveView(now?.workoutId)
  const chip = useAnimatedStyle(() => ({
    transform: [{ translateY: fingerY.value - 28 }],
  }))
  if (now === undefined || view === undefined) return null
  const asking = view.days.find(({ day }) => day === now.asking)
  return (
    <View
      testID="move-board"
      pointerEvents={asking === undefined ? 'none' : 'auto'}
      className="absolute inset-0 bg-background pt-safe pb-safe-or-3"
    >
      <View className="gap-0.5 px-4 pb-2 pt-2">
        <Text variant="heading">Move your {lower(view.title)}</Text>
        <Text variant="caption">
          {view.noneFits
            ? 'None of the days to the end of next week fits. Each says why.'
            : 'Drop it on a bright day.'}
        </Text>
      </View>
      <View
        className="flex-1 px-2"
        onLayout={({ nativeEvent: { layout } }) => {
          listTop = layout.y
        }}
      >
        {view.days.map((row) => (
          <View
            key={row.day}
            testID={`board-day-${row.state}${row.state === 'allowed' ? (row.holds.length > 0 ? '-busy' : '-empty') : ''}`}
            onLayout={({ nativeEvent: { layout } }) =>
              rowPlaces.set(row.day, {
                top: layout.y,
                bottom: layout.y + layout.height,
              })
            }
            className="flex-1"
          >
            {row.nextWeek ? <View className="mx-2 h-px bg-border" /> : null}
            <BoardRow
              row={row}
              over={row.day === now.over}
              title={view.title}
            />
          </View>
        ))}
      </View>
      {asking === undefined ? (
        <Animated.View
          pointerEvents="none"
          style={chip}
          className="absolute inset-x-4 top-0 min-h-12 justify-center rounded-xl border border-border bg-surface px-4 shadow-lg"
        >
          <Text className="font-semibold">{view.title}</Text>
        </Animated.View>
      ) : (
        <View className="gap-2 border-t border-sheet-border bg-sheet px-4 pt-3">
          <Text className="font-semibold">
            {`${formatWeekday(dateOf(asking.day))} has your ${lower(asking.holds[0]?.title ?? 'workout')}.`}
          </Text>
          {asking.swaps.length === 0 ? null : (
            <Button
              testID="board-swap"
              variant="outline"
              label="Swap them"
              onPress={() => {
                set(undefined)
                applyRow(db, asking, 'swap')
              }}
            />
          )}
          {asking.move === undefined ? null : (
            <Button
              testID="board-both"
              variant="outline"
              label={asking.move.label}
              onPress={() => {
                set(undefined)
                applyRow(db, asking, 'move')
              }}
            />
          )}
          <Button
            variant="plain"
            label="Cancel"
            onPress={() => set(undefined)}
          />
        </View>
      )}
    </View>
  )
}
