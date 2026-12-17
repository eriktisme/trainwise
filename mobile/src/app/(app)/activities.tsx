import { desc } from 'drizzle-orm'
import { router, useRoute } from 'expo-router'
import { Pressable, SectionList, Text as NativeText, View } from 'react-native'
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated'

import { describeActivity } from '@/activities/describe'
import { activityWeeks } from '@/activities/weeks'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import { rememberTitle } from '@/ui/back-history'
import { Icon } from '@/ui/icon'
import { BackLink } from '@/ui/screen'
import { SPORT_FILLS } from '@/ui/sport'
import { Text } from '@/ui/text'
import { TopBar, useTitleBottom } from '@/ui/top-bar'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'

const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

const readUpdate = (db: Database) => db.select().from(updateState).get()

const TABLES = [activities]
const UPDATE_TABLES = [updateState]

type ActivityRow = ReturnType<typeof readActivities>[number]

/** Every Activity, newest first and grouped by week, each opening its own screen; a list, since years of history can be thousands. */
export default function AllActivities() {
  rememberTitle(useRoute().key, 'All activities')
  const rows = useLiveQuery(readActivities, TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const today = useToday()
  const shown = screenState(rows.length > 0, update)
  const sections = activityWeeks(rows, today).map((week) => ({
    ...week,
    key: week.monday,
    data: week.activities,
  }))
  const list = useAnimatedRef<SectionList<ActivityRow>>()
  const offset = useScrollOffset(list)
  const { titleBottom, onTitleLayout } = useTitleBottom()
  return (
    <View testID="activities" className="flex-1 bg-background pt-safe">
      <View className="flex-1">
        <TopBar
          title="All activities"
          offset={offset}
          titleBottom={titleBottom}
          back={<BackLink back="Analytics" />}
        />
        <SectionList
          ref={list}
          sections={sections}
          keyExtractor={(row) => row.id}
          stickySectionHeadersEnabled={false}
          contentContainerClassName="px-4 pb-8"
          ListHeaderComponent={
            // Its padding inside, so where the title ends counts from the top of the list.
            <View className="pt-6" onLayout={onTitleLayout}>
              <Text variant="title">All activities</Text>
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
          renderSectionHeader={({ section }) => (
            <View
              testID="activity-week"
              accessible
              accessibilityRole="header"
              accessibilityLabel={`${section.label}, ${section.total}`}
              className="flex-row items-baseline justify-between gap-3 pt-6 pb-1"
            >
              <NativeText className="flex-1 font-sans text-[13px] font-semibold text-muted">
                {section.label}
              </NativeText>
              <NativeText className="font-sans text-[13px] font-semibold text-muted tabular-nums">
                {section.total}
              </NativeText>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <ActivityListRow
              activity={item}
              today={today}
              last={index === section.data.length - 1}
            />
          )}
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
      onPress={() => router.push(`/activity/${activity.id}`)}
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
