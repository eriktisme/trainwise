import { desc } from 'drizzle-orm'
import { router, useScrollToTop } from 'expo-router'
import { startTransition, useActionState, useRef } from 'react'
import {
  FlatList,
  type LayoutChangeEvent,
  RefreshControl,
  View,
} from 'react-native'
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'

import { describeActivity } from '@/activities/describe'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, importProgress, updateState } from '@/db/schema'
import { formatLongDay } from '@/format/format'
import { useToday } from '@/format/today'
import { describeArrival } from '@/home/arriving'
import {
  Arriving,
  Condition,
  GoalEvents,
  LastActivity,
  ThisWeek,
} from '@/home/sections'
import { TodayPlan, useHomePlan } from '@/home/today-plan'
import { ChangesNotice } from '@/outbox/changes-notice'
import { dayOf } from '@/plan/days'
import { HomeRaceRecap } from '@/race-recap/recap-view'
import { HomeRaceWeek } from '@/race-week/race-week-view'
import { HomeReadiness } from '@/readiness/readiness-card'
import { ImportNotice } from '@/providers/import-notice'
import { LostNotice } from '@/providers/lost-notice'
import { useIntervals } from '@/providers/intervals'
import { pullToUpdate } from '@/update/background'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { readImportProgress } from '@/update/update'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'
import { TopBar, useTitleBottom } from '@/ui/top-bar'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'

const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

const readUpdate = (db: Database) => db.select().from(updateState).get()

const TABLES = [activities]
const UPDATE_TABLES = [updateState]
const IMPORT_TABLES = [importProgress]

export default function Home() {
  const rows = useLiveQuery(readActivities, TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const progress = useLiveQuery(readImportProgress, IMPORT_TABLES)
  const db = useDatabase()
  const { refresh: refreshIntervals } = useIntervals()
  const [, refresh, isRefreshing] = useActionState(async () => {
    await Promise.all([pullToUpdate(db), refreshIntervals()])
  }, undefined)
  const today = useToday()
  const day = dayOf(today)
  const plan = useHomePlan(day, rows)
  const shown = screenState(rows.length > 0, update)
  const [last] = rows
  const list = useAnimatedRef<FlatList<(typeof rows)[number]>>()
  useScrollToTop(list)
  const offset = useScrollOffset(list)
  const { titleBottom } = useTitleBottom()
  // The title sits inside the header's first block, so its end is that block's top plus its own.
  const parts = useRef({ block: 0, row: 0 })
  const placeTitle =
    (part: 'block' | 'row') =>
    ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      parts.current[part] =
        part === 'block' ? layout.y : layout.y + layout.height
      titleBottom.value = parts.current.block + parts.current.row
    }
  const arrival = describeArrival(
    progress,
    rows.map(({ startedAt }) => startedAt)
  )

  return (
    <View className="flex-1 bg-background pt-safe">
      <View className="flex-1">
        <TopBar
          title="Today"
          offset={offset}
          titleBottom={titleBottom}
          back={<TabMark />}
          action={<TabActions from="Home" />}
          below={<TabStatus />}
        />
        <FlatList
          ref={list}
          testID="activities"
          data={rows}
          keyExtractor={(row) => row.id}
          contentContainerClassName="px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => startTransition(refresh)}
              // The mark in the bar shows the pull instead.
              tintColor="transparent"
            />
          }
          ListHeaderComponent={
            <View className="gap-4 pt-4 pb-1">
              <View onLayout={placeTitle('block')}>
                <Text testID="home-date" variant="caption">
                  {formatLongDay(today)}
                </Text>
                <View onLayout={placeTitle('row')}>
                  <Text variant="title">Today</Text>
                </View>
                <ChangesNotice />
                <LostNotice />
                <ImportNotice />
              </View>
              {/* In race week the Goal Event comes before anything waiting for an answer. */}
              <HomeRaceWeek today={day} />
              {/* After the race, how it went comes before anything waiting for an answer, as the race did. */}
              <HomeRaceRecap />
              {arrival === undefined ? null : <Arriving arrival={arrival} />}
              <HomeReadiness today={today} />
              <TodayPlan plan={plan} today={day} trained={rows} />
              <ListRow
                testID="something-hurts"
                title="Something hurts"
                detail="Tell TrainWise, and it eases your coming days"
                onPress={() => router.push('/pain?from=Home')}
                last
              />
              {plan.glance === undefined ? null : (
                <ThisWeek all={rows} today={today} glance={plan.glance} />
              )}
              {last === undefined ? (
                <NotYet
                  state={shown === 'ready' ? 'empty' : shown}
                  empty={{
                    title: 'No Activities yet',
                    message:
                      'Activities you record show up here, and stay here when you have no signal.',
                  }}
                />
              ) : (
                <>
                  <LastActivity activity={last} all={rows} today={today} />
                  {plan.glance === undefined ? (
                    <ThisWeek all={rows} today={today} />
                  ) : null}
                  <Condition today={today} />
                </>
              )}
              <GoalEvents today={today} />
              {last === undefined ? null : (
                <Text variant="heading" className="pt-2">
                  Recent activities
                </Text>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <ListRow
              testID="activity-row"
              title={item.name}
              detail={describeActivity(item, today)}
              onPress={() => router.push(`/activity/${item.id}`)}
            />
          )}
        />
      </View>
    </View>
  )
}
