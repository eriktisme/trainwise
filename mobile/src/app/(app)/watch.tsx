import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { Text as NativeText, View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import {
  activities,
  goalEvents,
  updateState,
  workoutDeliveries,
} from '@/db/schema'
import { readGoalEvents } from '@/goal-events/rows'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import {
  canSend,
  type WatchRow,
  type WatchStatus,
  watchProblem,
  watchRows,
} from '@/plan/watch'
import { useIntervals } from '@/providers/intervals'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Icon, type IconName } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Screen } from '@/ui/screen'
import { SPORT_FILLS } from '@/ui/sport'
import { EmptyState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

const readUpdate = (db: Database) => db.select().from(updateState).get()
const readDone = (db: Database) =>
  db.select({ workoutId: activities.workoutId }).from(activities).all()
const readDeliveries = (db: Database) =>
  db.select().from(workoutDeliveries).all()

const UPDATE_TABLES = [updateState]
const DELIVERY_TABLES = [workoutDeliveries]
const ACTIVITY_TABLES = [activities]
const GOAL_EVENT_TABLES = [goalEvents]

// Each status in words and a mark, so none is told by colour alone.
const STATUS: Readonly<
  Record<
    WatchStatus,
    {
      readonly words: string
      readonly icon?: IconName
      readonly tone: string
      readonly accent: string
    }
  >
> = {
  'on-watch': {
    words: 'On watch',
    icon: 'check',
    tone: 'text-positive',
    accent: 'accent-positive',
  },
  sending: { words: 'Sending', tone: 'text-muted', accent: 'accent-muted' },
  'not-sent': {
    words: 'Not sent',
    icon: 'caution',
    tone: 'text-caution',
    accent: 'accent-caution',
  },
  waiting: { words: 'Waiting', tone: 'text-muted', accent: 'accent-muted' },
  'app-only': { words: 'App only', tone: 'text-muted', accent: 'accent-muted' },
}

function Row({
  row,
  last,
}: {
  readonly row: WatchRow
  readonly last: boolean
}) {
  const status = STATUS[row.status]
  return (
    <Stacking>
      {(stacked) => (
        <View
          testID={`watch-${row.status}`}
          accessible
          accessibilityLabel={`${row.title}, ${row.detail}, ${status.words}`}
          className={`min-h-11 flex-row gap-3 py-2.5 ${stacked ? 'items-start' : 'items-center'} ${last ? '' : 'border-b border-border'}`}
        >
          <View
            className={`size-2 rounded-full ${stacked ? 'mt-3' : ''} ${SPORT_FILLS[row.sport]}`}
          />
          <View
            className={`flex-1 gap-x-3 gap-y-0.5 ${stacked ? '' : 'flex-row items-center'}`}
          >
            <View className={`gap-0.5 ${stacked ? '' : 'flex-1'}`}>
              <Text className="font-medium">{row.title}</Text>
              <Text variant="caption">{row.detail}</Text>
            </View>
            <View className="flex-row items-center gap-1">
              {status.icon === undefined ? null : (
                <Icon
                  name={status.icon}
                  size={14}
                  colorClassName={status.accent}
                />
              )}
              <NativeText
                className={`font-sans text-xs font-semibold ${status.tone}`}
              >
                {status.words}
              </NativeText>
            </View>
          </View>
        </View>
      )}
    </Stacking>
  )
}

/** What is on the Athlete's watch for the coming week, and what did not get there. */
export default function WatchScreen() {
  const db = useDatabase()
  const today = useToday()
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const deliveries = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const done = useLiveQuery(readDone, ACTIVITY_TABLES)
  const { state: intervals } = useIntervals()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)

  const rows =
    current === undefined
      ? []
      : watchRows(current.phases, deliveries, events, {
          today,
          done: new Set(done.flatMap(({ workoutId }) => workoutId ?? [])),
          connected: canSend(intervals.status),
        })
  const problem = watchProblem(rows, canSend(intervals.status))
  const state = screenState(current !== undefined, update)
  const offline = update?.failure === 'offline'

  return (
    <Screen
      title="On your watch"
      back="Plan"
      refresh={{ onRefresh: () => startTransition(refresh), refreshing }}
    >
      <View className="-mt-3">
        <LastUpdatedLine />
      </View>
      <Text variant="caption" tone="foreground">
        Approved workouts go to Intervals.icu, which puts them on your Garmin
        calendar. Today and the next six days are kept in step.
      </Text>
      {state === 'loading' ? (
        <LoadingState label="Bringing in your season plan" />
      ) : current === undefined ? (
        <EmptyState
          title="Nothing on your watch yet"
          message="Once you approve a season plan, its runs and rides for the coming week go to your watch."
          action={{
            label: 'Go to your plan',
            onPress: () => router.navigate('/plan'),
          }}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nothing planned this week"
          message="Workouts go to your watch as their days come within a week."
        />
      ) : (
        <View testID="watch-rows">
          {rows.map((row, at) => (
            <Row key={row.workoutId} row={row} last={at === rows.length - 1} />
          ))}
        </View>
      )}
      {problem === undefined ? null : (
        <View
          testID="watch-problem"
          accessibilityRole="alert"
          className="gap-3 rounded-2xl bg-caution-soft p-4"
        >
          <View className="flex-row gap-2">
            <Icon
              name="caution"
              size={20}
              line="body"
              colorClassName="accent-caution"
            />
            <View className="flex-1 gap-1">
              <Text className="font-semibold">{problem.title}</Text>
              <Text>{problem.message}</Text>
            </View>
          </View>
          {problem.reconnect ? (
            <Button
              label="Connect Intervals.icu again"
              variant="outline"
              onPress={() => router.push('/intervals')}
            />
          ) : null}
        </View>
      )}
      {offline ? (
        <View
          testID="watch-offline"
          className="gap-1 rounded-2xl bg-surface p-4"
        >
          <Text className="font-semibold">No signal</Text>
          <Text variant="caption" tone="foreground">
            This is how things stood at the last update. Your plan and workouts
            are on this phone, so they still open, and your watch keeps what it
            already has.
          </Text>
        </View>
      ) : null}
    </Screen>
  )
}
