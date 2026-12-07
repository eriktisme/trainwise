import { desc } from 'drizzle-orm'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { FlatList, Pressable, RefreshControl, View } from 'react-native'

import { AccountAvatar } from '@/account/account-avatar'
import { describeActivity } from '@/activities/describe'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, goalEvents, intervalsConnection } from '@/db/schema'
import { countGoalEvents, describeGoalEventCount } from '@/goal-events/describe'
import { ChangesNotice } from '@/outbox/changes-notice'
import { ImportNotice } from '@/providers/import-notice'
import { useIntervals } from '@/providers/intervals'
import { connectionLabel, rememberedConnection } from '@/providers/remembered'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { updateNow } from '@/update/background'
import { ListRow } from '@/ui/list-row'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

const TABLES = [activities]
const CONNECTION_TABLES = [intervalsConnection]
const GOAL_EVENT_TABLES = [goalEvents]

export default function Home() {
  const rows = useLiveQuery(readActivities, TABLES)
  const db = useDatabase()
  const { state } = useIntervals()
  const remembered = useLiveQuery(rememberedConnection, CONNECTION_TABLES)
  const goalEventCount = useLiveQuery(countGoalEvents, GOAL_EVENT_TABLES)
  const [, refresh, isRefreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)

  return (
    <View className="flex-1 bg-background pt-safe">
      <FlatList
        testID="activities"
        data={rows}
        keyExtractor={(row) => row.id}
        contentContainerClassName="px-4 pb-8"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => startTransition(refresh)}
          />
        }
        ListHeaderComponent={
          // pt-4, as the 44-point avatar centres the title 4 points lower than on other tabs.
          <View className="gap-0.5 pt-4 pb-4">
            <View className="flex-row items-center justify-between">
              <Text variant="title">Activities</Text>
              <Pressable
                testID="account"
                accessibilityRole="button"
                accessibilityLabel="Account"
                accessibilityHint="Opens your profile, Intervals.icu and signing out"
                onPress={() => router.push('/account')}
                className="rounded-full active:opacity-70"
              >
                <AccountAvatar />
              </Pressable>
            </View>
            <LastUpdatedLine />
            <ChangesNotice />
            <ListRow
              testID="intervals-link"
              title="Intervals.icu"
              value={connectionLabel(state.status, remembered)}
              onPress={() => router.push('/intervals')}
            />
            {/* Until the Plan tab turns on in Stage 2, Home is where Goal Events are reached. */}
            <ListRow
              testID="goal-events-link"
              title="Goal events"
              value={describeGoalEventCount(goalEventCount)}
              onPress={() => router.push('/goal-events')}
            />
            <ImportNotice />
          </View>
        }
        renderItem={({ item }) => (
          <ListRow title={item.name} detail={describeActivity(item)} />
        )}
        ListEmptyComponent={
          <EmptyState
            title="No Activities yet"
            message="Activities you record show up here, and stay here when you have no signal."
          />
        }
      />
    </View>
  )
}
