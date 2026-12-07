import { UserButton } from '@clerk/expo/native-components'
import { desc } from 'drizzle-orm'
import { startTransition, useActionState } from 'react'
import { FlatList, RefreshControl, Text, View } from 'react-native'

import { describeActivity } from '@/activities/format'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { LastUpdatedLine } from '@/sync/last-updated-line'
import { fetchChangesNow } from '@/sync/background'

const readActivities = (db: Database) =>
  db.select().from(activities).orderBy(desc(activities.startedAt)).all()

const TABLES = [activities]

export default function Home() {
  const rows = useLiveQuery(readActivities, TABLES)
  const db = useDatabase()
  const [, refresh, isRefreshing] = useActionState(async () => {
    await fetchChangesNow(db)
  }, undefined)

  return (
    <View className="flex-1 bg-background pt-safe">
      <FlatList
        testID="activities"
        data={rows}
        keyExtractor={(row) => row.id}
        contentContainerClassName="grow pb-safe"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => startTransition(refresh)}
          />
        }
        ListHeaderComponent={
          <View className="gap-1 px-4 pt-2 pb-4">
            <View className="flex-row items-center justify-between">
              <Text
                accessibilityRole="header"
                className="font-sans text-4xl font-bold text-foreground"
              >
                Activities
              </Text>
              <View className="size-11">
                <UserButton />
              </View>
            </View>
            <LastUpdatedLine />
          </View>
        }
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => (
          <View accessible className="gap-0.5 px-4 py-3">
            <Text className="font-sans text-base font-medium text-foreground">
              {item.name}
            </Text>
            <Text className="font-sans text-sm text-muted">
              {describeActivity(item)}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          <View className="flex-1 items-center justify-center gap-1 px-8 pb-16">
            <Text className="font-sans text-lg font-semibold text-foreground">
              No Activities yet
            </Text>
            <Text className="text-center font-sans text-base text-muted">
              Activities you record show up here, and stay here when you have no
              signal.
            </Text>
          </View>
        }
      />
    </View>
  )
}

function Separator() {
  return <View className="ml-4 h-px bg-border" />
}
