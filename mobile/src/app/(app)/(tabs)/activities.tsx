import { desc } from 'drizzle-orm'
import { router, useScrollToTop } from 'expo-router'
import { startTransition, useActionState } from 'react'
import {
  Pressable,
  RefreshControl,
  FlatList,
  Text as NativeText,
  View,
} from 'react-native'
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'

import { describeActivity } from '@/activities/describe'
import { activityWeeks, ofSport, sportChoices } from '@/activities/weeks'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import { Icon } from '@/ui/icon'
import { SegmentedControl } from '@/ui/segmented-control'
import { SPORT_FILLS } from '@/ui/sport'
import { Text } from '@/ui/text'
import { TopBar, useTitleBottom } from '@/ui/top-bar'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'
import { pullToUpdate } from '@/update/background'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'

const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

const readUpdate = (db: Database) => db.select().from(updateState).get()

const TABLES = [activities]
const UPDATE_TABLES = [updateState]

type ActivityRow = ReturnType<typeof readActivities>[number]

type Item =
  | {
      readonly kind: 'week'
      readonly key: string
      readonly week: ReturnType<typeof activityWeeks<ActivityRow>>[number]
    }
  | {
      readonly kind: 'activity'
      readonly key: string
      readonly activity: ActivityRow
      readonly last: boolean
    }

const choose = (_: string, next: string): string => next

/**
 * The Activities tab: every Activity, newest first and grouped by week, each
 * opening its own screen, filtered by Sport once there is more than one; a
 * list, since years of history can be thousands.
 */
export default function Activities() {
  const db = useDatabase()
  const rows = useLiveQuery(readActivities, TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const today = useToday()
  const [choice, chooseSport] = useActionState(choose, 'All')
  const [, refresh, refreshing] = useActionState(async () => {
    await pullToUpdate(db)
  }, undefined)
  const choices = sportChoices(rows)
  const shown = screenState(rows.length > 0, update)
  // One flat list of week headers and their Activities, so it scrolls to the top and measures the way every tab does.
  const items: Item[] = activityWeeks(ofSport(rows, choice), today).flatMap(
    (week) => [
      { kind: 'week' as const, key: week.monday, week },
      ...week.activities.map((activity, at) => ({
        kind: 'activity' as const,
        key: activity.id,
        activity,
        last: at === week.activities.length - 1,
      })),
    ]
  )
  const list = useAnimatedRef<FlatList<Item>>()
  useScrollToTop(list)
  const offset = useScrollOffset(list)
  const { titleBottom, onTitleLayout } = useTitleBottom()
  return (
    <View testID="activities" className="flex-1 bg-background pt-safe">
      <View className="flex-1">
        <TopBar
          title="Activities"
          offset={offset}
          titleBottom={titleBottom}
          back={<TabMark />}
          action={<TabActions from="Activities" />}
          below={<TabStatus />}
        />
        <FlatList
          ref={list}
          data={items}
          keyExtractor={(item) => item.key}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => startTransition(refresh)}
              // The mark in the bar shows the pull instead.
              tintColor="transparent"
            />
          }
          contentContainerClassName="px-4 pb-8"
          ListHeaderComponent={
            // Its padding inside, so where the title ends counts from the top of the list.
            <View className="gap-4">
              <View className="pt-4" onLayout={onTitleLayout}>
                <Text variant="title">Activities</Text>
              </View>
              {choices.length === 0 ? null : (
                <SegmentedControl
                  label="Sport"
                  options={choices}
                  value={choices.includes(choice) ? choice : 'All'}
                  onChange={(next) => startTransition(() => chooseSport(next))}
                />
              )}
            </View>
          }
          ListEmptyComponent={
            shown === 'ready' ? undefined : (
              <View className="pt-4">
                <NotYet
                  state={shown}
                  empty={{
                    title: 'No Activities yet',
                    message:
                      'Activities you record show up here, and stay here when you have no signal.',
                  }}
                />
              </View>
            )
          }
          renderItem={({ item }) =>
            item.kind === 'activity' ? (
              <ActivityListRow
                activity={item.activity}
                today={today}
                last={item.last}
              />
            ) : (
              <View
                testID="activity-week"
                accessible
                accessibilityRole="header"
                accessibilityLabel={`${item.week.label}, ${item.week.total}`}
                className="flex-row items-baseline justify-between gap-3 pt-6 pb-1"
              >
                <NativeText className="flex-1 font-sans text-[13px] font-semibold text-muted">
                  {item.week.label}
                </NativeText>
                <NativeText className="font-sans text-[13px] font-semibold text-muted tabular-nums">
                  {item.week.total}
                </NativeText>
              </View>
            )
          }
        />
      </View>
    </View>
  )
}

function ActivityListRow({
  activity,
  today,
  last,
}: {
  readonly activity: ActivityRow
  readonly today: Date
  readonly last: boolean
}) {
  const detail = describeActivity(activity, today)
  return (
    <Pressable
      testID="activity-row"
      accessibilityRole="button"
      accessibilityLabel={`${activity.name}, ${detail}`}
      onPress={() => router.push(`/activity/${activity.id}?from=Activities`)}
      className={`min-h-11 flex-row items-center gap-3 py-3 active:opacity-70 ${last ? '' : 'border-b border-border'}`}
    >
      <View className={`size-7 rounded-lg ${SPORT_FILLS[activity.sport]}`} />
      <View className="flex-1 gap-0.5">
        <Text className="font-medium">{activity.name}</Text>
        <Text variant="caption">{detail}</Text>
      </View>
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}
