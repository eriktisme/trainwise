import { router, useLocalSearchParams } from 'expo-router'
import { useRef } from 'react'
import { Pressable, View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, updateState } from '@/db/schema'
import { newId, saveChange } from '@/outbox/send'
import { dateOf, endOfNextWeek } from '@/plan/days'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { workoutTitle } from '@/plan/workout'
import { findWorkout } from '@/plan/workout-detail'
import {
  canChange,
  checkedWords,
  type Choice,
  optionsView,
  readWorkoutOptions,
  WORKOUT_OPTION_TABLES,
} from '@/plan/workout-options'
import { formatLongDay } from '@/format/format'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { Icon } from '@/ui/icon'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

const UPDATE_TABLES = [updateState]
const ACTIVITY_TABLES = [activities]

const readUpdate = (db: Database) => db.select().from(updateState).get()
const readDone = (db: Database) =>
  db.select({ workoutId: activities.workoutId }).from(activities).all()

const TITLE = 'Change this workout'

/**
 * Every checked way to change one Workout of the current plan, grouped as
 * move, swap, shorten and make easier, each with what it does to the Week,
 * then those left out with why. Read from the phone, so it opens offline;
 * choosing one asks TrainWise to draft it as a Proposal and opens it.
 */
export default function ChangeWorkoutScreen() {
  const { id, from } = useLocalSearchParams<{
    id: string
    /** Plan when opened from the Week; otherwise the Workout's own screen opened it. */
    from?: string
  }>()
  const backTo = from === 'Plan' ? '/plan' : '/'
  const db = useDatabase()
  const today = useToday()
  const chosen = useRef(false)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const done = useLiveQuery(readDone, ACTIVITY_TABLES)
  const stored = useLiveQuery(readWorkoutOptions, WORKOUT_OPTION_TABLES).find(
    (each) => each.workoutId === id
  )
  const found = current === undefined ? undefined : findWorkout(current, id)

  if (found === undefined)
    return (
      <Screen title={TITLE} back={from ?? 'Workout'} backTo={backTo}>
        <EmptyState
          title="This workout is no longer in your plan"
          message="Your season plan changed since you opened it. The Week on the Plan tab shows what is planned now."
        />
      </Screen>
    )

  const { workout, week } = found
  const title = workoutTitle(workout, undefined)
  const back = from ?? title
  const day = formatLongDay(dateOf(workout.date))
  // Opened from the Workout, its name is already the link back.
  const eyebrow = from === undefined ? day : `${title} · ${day}`
  const doneIds = new Set(done.flatMap(({ workoutId }) => workoutId ?? []))
  const open = canChange(workout, {
    withOptions: new Set(stored === undefined ? [] : [stored.workoutId]),
    today,
    done: doneIds,
    week: week.workouts,
  })

  if (stored === undefined || !open) {
    // Everything else that stops a change is checked with the options, which an Update brings.
    const past =
      workout.date < today ||
      !canChange(workout, {
        withOptions: new Set([id]),
        today,
        done: doneIds,
        week: week.workouts,
      })
    const later = workout.date > endOfNextWeek(today)
    return (
      <Screen title={TITLE} eyebrow={eyebrow} back={back} backTo={backTo}>
        {past ? (
          <EmptyState
            title="This workout can no longer change"
            message="Its day has passed, or you have already trained today."
          />
        ) : later ? (
          <EmptyState
            title="Not yet"
            message="You can change a workout from today to the end of next week."
          />
        ) : (
          <EmptyState
            title="No options on this phone yet"
            message="TrainWise checks the ways to change a workout on its server, and they come with your next update."
            action={{ label: 'Update now', onPress: () => updateNow(db) }}
          />
        )}
      </Screen>
    )
  }

  const view = optionsView(stored.options, {
    workout: { ...workout, id },
    week,
  })
  const offline = update?.failure === 'offline'
  const choose = (choice: Choice) => {
    // A second tap, before the screen gives way to the Proposal, would draft a second one.
    if (chosen.current) return
    chosen.current = true
    const proposalId = newId()
    saveChange(db, {
      name: 'chooseWorkoutOption',
      payload: { proposalId, ...choice },
    })
    void updateNow(db)
    router.replace({
      pathname: '/proposal/[id]',
      params: { id: proposalId, from: back },
    })
  }

  return (
    <Screen title={TITLE} eyebrow={eyebrow} back={back} backTo={backTo}>
      <Text testID="options-intro" className="-mt-2">
        {view.groups.length === 0
          ? 'None fits this week: each way to change it would break a rule that keeps your week sound.'
          : 'Each one is checked against your plan. Choosing one drafts a change for you to approve.'}
      </Text>
      {offline ? (
        <View
          testID="options-offline"
          accessible
          className="flex-row gap-2.5 rounded-2xl bg-surface p-4"
        >
          <View className="pt-0.5">
            <Icon
              name="caution"
              className="size-4.5"
              colorClassName="accent-muted"
            />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="font-semibold">No signal</Text>
            <Text variant="caption" tone="foreground">
              {checkedWords(stored.checkedAt, today)} Choose one and TrainWise
              drafts it once you have signal, checked against your plan as it is
              then.
            </Text>
          </View>
        </View>
      ) : null}
      {view.groups.map((group) => (
        <View key={group.label} className="gap-2">
          <Text variant="label" tone="muted" accessibilityRole="header">
            {group.label}
          </Text>
          {group.rows.map((row) => (
            <Pressable
              key={row.key}
              testID={`option-${row.choice.kind}`}
              accessibilityRole="button"
              accessibilityLabel={row.spoken}
              accessibilityHint="Drafts this change for you to approve"
              onPress={() => choose(row.choice)}
              className="min-h-11 flex-row items-center gap-3 rounded-xl bg-surface px-3.5 py-3 active:opacity-70"
            >
              <View className="flex-1 gap-1">
                <Text className="font-semibold">{row.title}</Text>
                <Text variant="caption">{row.detail}</Text>
                <Text variant="caption" tone="foreground">
                  <Text
                    variant="caption"
                    tone="foreground"
                    className="font-semibold"
                  >
                    Week
                  </Text>{' '}
                  {row.effect}
                </Text>
              </View>
              <Icon
                name="forward"
                className="size-4"
                colorClassName="accent-muted"
              />
            </Pressable>
          ))}
        </View>
      ))}
      {view.leftOut.length === 0 ? null : (
        <View testID="options-left-out" className="gap-1 pt-1">
          <Text variant="heading">Not offered</Text>
          <Text variant="caption" className="pb-1">
            Each of these would break a rule that keeps your week sound.
          </Text>
          {view.leftOut.map((row) => (
            <View
              key={row.key}
              accessible
              accessibilityLabel={`${row.title}, not offered. ${row.why}`}
              className="gap-0.5 border-b border-border py-2.5"
            >
              <Text tone="muted" className="text-md font-medium">
                {row.title}
              </Text>
              <Text variant="caption" tone="foreground">
                {row.why}
              </Text>
            </View>
          ))}
        </View>
      )}
      {view.groups.length === 0 ? (
        <Text>
          Doing it as planned, or not at all, is always fine. If you miss it,
          TrainWise offers what to do with the rest of your week.
        </Text>
      ) : null}
    </Screen>
  )
}
