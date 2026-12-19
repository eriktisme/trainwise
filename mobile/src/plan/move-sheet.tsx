import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, workoutDeliveries } from '@/db/schema'
import { formatDay, formatLongDay, formatWeekday } from '@/format/format'
import { canSend } from '@/plan/watch'
import { useIntervals } from '@/providers/intervals'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { applyHandChoice, moveBack } from './apply-hand'
import { dateOf } from './days'
import { MOVE_TABLES, moveFactsOf, readMoveState } from './hand-change'
import { type DayAction, type DayRow, moveView } from './move'
import { watchStatusOf } from './watch'

const readDone = (db: Database) =>
  db.select({ workoutId: activities.workoutId }).from(activities).all()
const DONE_TABLES = [activities]
const readDeliveries = (db: Database) =>
  db.select().from(workoutDeliveries).all()
const DELIVERY_TABLES = [workoutDeliveries]

const workoutOf = (db: Database, workoutId: string | null) =>
  readMoveState(db)
    .shown?.phases.flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
    .find((each) => each.id === workoutId)

/** Why moving waits, in a line, for each state that is not open. */
const WAITS: Readonly<
  Record<'none' | 'stale' | 'locked', { title: string; message: string }>
> = {
  none: {
    title: 'Moving waits for an update',
    message:
      'TrainWise checks the days each workout may go to on its server, and they come with your next update.',
  },
  stale: {
    title: 'Moving waits for an update',
    message:
      'The days this workout may go to were checked on an earlier day, so they may no longer fit your week.',
  },
  locked: {
    title: 'Waiting for an update',
    message:
      'Your last change could affect this workout, so TrainWise checks its days again before it moves.',
  },
}

function Notice({
  testID,
  title,
  message,
  action,
}: {
  readonly testID: string
  readonly title: string
  readonly message: string
  readonly action?: ReturnType<typeof Button>
}) {
  return (
    <View testID={testID} className="gap-2 rounded-xl bg-surface p-4">
      <View accessible className="gap-0.5">
        <Text className="font-semibold">{title}</Text>
        <Text variant="caption" tone="foreground">
          {message}
        </Text>
      </View>
      {action}
    </View>
  )
}

function DayChoice({
  row,
  title,
  open,
  onOpen,
  onApply,
}: {
  readonly row: DayRow
  /** The Workout's, for the day it is on. */
  readonly title: string
  readonly open: boolean
  readonly onOpen: () => void
  readonly onApply: (action: DayAction, swap: boolean) => void
}) {
  const bright = row.state === 'allowed' || row.state === 'back'
  const asks = row.state === 'allowed' && row.holds.length > 0
  const holds =
    row.holds.length === 0
      ? row.state === 'from'
        ? title
        : 'Nothing planned'
      : row.holds.map(({ line }) => line).join(' · ')
  const press = () => {
    if (!bright) return
    if (asks) return onOpen()
    if (row.move !== undefined) onApply(row.move, false)
  }
  return (
    <View
      className={`border-b border-border ${row.nextWeek ? 'border-t-2 border-t-border' : ''}`}
    >
      <Pressable
        testID={`move-day-${row.state}${row.state === 'allowed' ? (row.holds.length > 0 ? '-busy' : '-empty') : ''}`}
        accessibilityRole={bright ? 'button' : undefined}
        accessibilityState={{
          disabled: !bright,
          expanded: asks ? open : undefined,
        }}
        accessibilityLabel={row.spoken}
        accessibilityHint={
          !bright
            ? undefined
            : asks
              ? 'Asks to swap them or keep both'
              : 'Moves it here at once'
        }
        onPress={press}
        className={bright ? 'active:opacity-70' : ''}
      >
        <Stacking>
          {(stacked) => (
            <View
              className={`min-h-14 gap-3 py-2.5 ${stacked ? '' : 'flex-row items-center'}`}
            >
              {/* Stacked at the accessibility sizes, where a fixed column breaks the weekday letter by letter. */}
              <View
                className={`${stacked ? 'flex-row items-baseline gap-2' : 'w-12'} ${bright || row.state === 'from' ? '' : 'opacity-50'}`}
              >
                <Text className="font-semibold">{row.weekday}</Text>
                <Text variant="caption">{row.date}</Text>
              </View>
              <View
                className={`flex-1 gap-0.5 ${bright || row.state === 'from' ? '' : 'opacity-50'}`}
              >
                <Text className="font-medium">{holds}</Text>
                {row.line === undefined ? null : (
                  <Text variant="caption" tone={bright ? 'accent' : 'muted'}>
                    {row.line}
                  </Text>
                )}
              </View>
              {bright && !asks && !stacked ? (
                <Icon name="forward" size={16} colorClassName="accent-muted" />
              ) : null}
            </View>
          )}
        </Stacking>
      </Pressable>
      {open ? (
        <View className="gap-2 pb-3">
          {row.swaps.map((swap) => (
            <Button
              key={swap.label}
              testID="move-swap"
              variant="outline"
              label={row.swaps.length === 1 ? 'Swap them' : swap.label}
              onPress={() => onApply(swap, true)}
            />
          ))}
          {row.move === undefined ? null : (
            <Button
              testID="move-both"
              variant="outline"
              label={row.move.label}
              onPress={() => onApply(row.move!, false)}
            />
          )}
        </View>
      ) : null}
    </View>
  )
}

/**
 * The days one Workout may go to, from today to the end of next week, as
 * the hold shows them, for a tap rather than a drag: each allowed day
 * applies at once, a day with a Workout asks to swap them or keep both, and
 * each refused day says why. Shortening it and making it easier sit under
 * the days. Read from the phone, so it works without signal.
 */
export function MoveSheet({
  workoutId,
  fromWorkout,
}: {
  readonly workoutId: string
  /** Opened from the Workout's own screen, which a change of its day leaves for the list it came from. */
  readonly fromWorkout: boolean
}) {
  const db = useDatabase()
  const today = useToday()
  const state = useLiveQuery(readMoveState, MOVE_TABLES)
  const done = useLiveQuery(readDone, DONE_TABLES)
  const sent = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const { state: intervals } = useIntervals()
  const [opened, open] = useActionState(
    (_: string | undefined, day: string | undefined) => day,
    undefined
  )
  const doneIds = new Set(done.flatMap(({ workoutId: id }) => id ?? []))
  const facts = moveFactsOf(state, workoutId, today, doneIds)
  if (facts === undefined)
    return (
      <View className="gap-2 px-4 pt-6 pb-safe-or-4">
        <Text variant="heading">This workout is no longer in your plan</Text>
        <Text>Your season plan changed since you opened it.</Text>
      </View>
    )
  const view = moveView(facts)
  const { workout } = facts
  const apply = (action: DayAction, swap: boolean) => {
    const { kind, date, swapWith } = action.choice
    // TrainWise names a Workout by its day, so one on another day comes back from the next Update as a new one; the list shows where it went.
    router.dismiss(fromWorkout && kind !== 'shorten' && kind !== 'ease' ? 2 : 1)
    if (kind === 'shorten' || kind === 'ease') {
      applyHandChoice(db, action.choice, workout, undefined)
      return
    }
    const row = view.days.find(({ day }) => day === date)
    if (row?.state === 'back') {
      moveBack(db, row.undo ?? null, action.choice, workout)
      return
    }
    applyHandChoice(
      db,
      action.choice,
      workout,
      workoutOf(db, swap ? swapWith : (row?.holds[0]?.id ?? null))
    )
  }
  // A change waiting for signal leaves the watch with the day it had.
  const onWatch =
    facts.pending &&
    watchStatusOf(
      workout,
      sent.find((each) => each.workoutId === workout.id),
      { done: doneIds, connected: canSend(intervals.status) }
    )?.status === 'on-watch'
  const waits =
    view.state === 'none' || view.state === 'stale' || view.state === 'locked'
      ? WAITS[view.state]
      : undefined
  const changes = [view.shorten, view.ease].filter((each) => each !== undefined)
  return (
    <ScrollView contentContainerClassName="gap-4 px-4 pt-6 pb-safe-or-4">
      <View className="gap-0.5">
        <Text variant="heading" accessibilityRole="header">
          Move or change
        </Text>
        <Text variant="caption">
          {`${view.title} · ${formatLongDay(dateOf(workout.date))}`}
        </Text>
      </View>
      {view.state === 'gone' ? (
        <Notice
          testID="move-gone"
          title="This workout can no longer change"
          message="Its day has passed, or you have already trained today."
        />
      ) : view.state === 'later' ? (
        <Notice
          testID="move-later"
          title="Not yet"
          message="You can move a workout from today to the end of next week."
        />
      ) : waits === undefined ? null : (
        <Notice
          testID="move-waits"
          title={waits.title}
          message={
            view.state === 'stale' && facts.stored !== undefined
              ? `The days this workout may go to were checked on ${formatDay(facts.stored.checkedAt, dateOf(today))}, so they may no longer fit your week.`
              : waits.message
          }
          action={
            <Button
              variant="outline"
              label="Update now"
              onPress={() => updateNow(db)}
            />
          }
        />
      )}
      {onWatch ? (
        <Text testID="move-watch" variant="caption" tone="foreground">
          {`Your watch keeps it on ${formatWeekday(dateOf(facts.back?.day ?? workout.date))} until this change reaches TrainWise.`}
        </Text>
      ) : null}
      {view.noneFits ? (
        <Text testID="move-none-fits">
          None of the days to the end of next week fits. Each says why below.
        </Text>
      ) : null}
      {view.state === 'gone' || view.state === 'later' ? null : (
        <View>
          {view.days.map((row) => (
            <DayChoice
              key={row.day}
              row={row}
              title={view.title}
              open={opened === row.day}
              onOpen={() =>
                startTransition(() =>
                  open(opened === row.day ? undefined : row.day)
                )
              }
              onApply={apply}
            />
          ))}
        </View>
      )}
      {changes.length === 0 ? null : (
        <View className="gap-2">
          <Text variant="label" tone="muted" accessibilityRole="header">
            {`Or keep it on ${formatWeekday(dateOf(workout.date))}`}
          </Text>
          {changes.map((change) => (
            <View key={change.choice.kind} className="gap-1">
              <Button
                testID={`move-${change.choice.kind}`}
                variant="outline"
                label={change.label}
                hint={change.effect}
                onPress={() => apply(change, false)}
              />
              <Text variant="caption">{change.effect}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  )
}
