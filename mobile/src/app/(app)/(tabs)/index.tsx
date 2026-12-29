import { useScrollToTop } from 'expo-router'
import { startTransition, useActionState, useRef } from 'react'
import {
  type LayoutChangeEvent,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native'
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { importProgress } from '@/db/schema'
import { AccessEndedLine, useAccessEnded } from '@/subscription/ended'
import { useToday } from '@/format/today'
import { describeArrival } from '@/home/arriving'
import { Arriving, NextDays, WeekLine } from '@/home/sections'
import { TodayPlan, useHomePlan } from '@/home/today-plan'
import { CannotReachNotice } from '@/update/last-updated-line'
import { ChangesNotice } from '@/outbox/changes-notice'
import { dayOf } from '@/plan/days'
import { HomeRaceRecap } from '@/race-recap/recap-view'
import { HomeRaceWeek } from '@/race-week/race-week-view'
import { TodayCheckIn } from '@/readiness/check-in-card'
import { HomeDateLine } from '@/readiness/readiness-word'
import { ImportNotice } from '@/providers/import-notice'
import { LostNotice } from '@/providers/lost-notice'
import { useIntervals } from '@/providers/intervals'
import { pullToUpdate } from '@/update/background'
import { readImportProgress } from '@/update/update'
import { Text } from '@/ui/text'
import { TopBar, useTitleBottom } from '@/ui/top-bar'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'
import { TellHint } from '@/tabs/tell-hint'
import { ACTIVITY_TABLES, readActivities } from '@/activities/rows'

const IMPORT_TABLES = [importProgress]

/** Home answers one question, what to do today: today, the coming days and the week, and what only matters for now. */
export default function Home() {
  const rows = useLiveQuery(readActivities, ACTIVITY_TABLES)
  const progress = useLiveQuery(readImportProgress, IMPORT_TABLES)
  const db = useDatabase()
  const { refresh: refreshIntervals } = useIntervals()
  const [, refresh, isRefreshing] = useActionState(async () => {
    await Promise.all([pullToUpdate(db), refreshIntervals()])
  }, undefined)
  const today = useToday()
  const ended = useAccessEnded()
  const day = dayOf(today)
  const plan = useHomePlan(day, rows)
  const scrolled = useAnimatedRef<ScrollView>()
  useScrollToTop(scrolled)
  const offset = useScrollOffset(scrolled)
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
          back={
            <TabMark
              toTop={() => scrolled.current?.scrollTo({ y: 0, animated: true })}
            />
          }
          action={<TabActions from="Home" />}
          below={
            <>
              <TabStatus onHome />
              <TellHint />
            </>
          }
        />
        <ScrollView
          ref={scrolled}
          testID="home"
          contentContainerClassName="gap-4 px-4 pt-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => startTransition(refresh)}
              // The mark in the bar shows the pull instead.
              tintColor="transparent"
            />
          }
        >
          <View onLayout={placeTitle('block')} className="gap-0.5">
            <View onLayout={placeTitle('row')}>
              <Text variant="title">Today</Text>
            </View>
            <HomeDateLine today={today} />
            {ended ? (
              <View className="pt-2">
                <AccessEndedLine ended={ended} />
              </View>
            ) : null}
            <CannotReachNotice className="pt-2" />
            <ChangesNotice />
            <LostNotice />
            <ImportNotice />
          </View>
          {/* In race week the Goal Event comes before today's Workout. */}
          <HomeRaceWeek today={day} />
          {/* After the race, how it went comes first, as the race did. */}
          <HomeRaceRecap />
          {arrival === undefined ? null : <Arriving arrival={arrival} />}
          {/* Asked only on a morning its answer can change today, so it sits above today's Workout. */}
          <TodayCheckIn today={day} />
          <TodayPlan plan={plan} today={day} trained={rows} />
          <NextDays days={plan.next} today={day} movable />
          {plan.glance === undefined ? null : <WeekLine glance={plan.glance} />}
        </ScrollView>
      </View>
    </View>
  )
}
