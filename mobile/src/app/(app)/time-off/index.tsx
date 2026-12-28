import { router } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { startChange } from '@/subscription/start-change'
import { useLiveQuery } from '@/db/live-query'
import {
  describeTimeOff,
  readTimeOff,
  splitByToday,
  TIME_OFF_TABLES,
} from '@/time-off/list'
import { dateOf } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { AfterFirstUpdate } from '@/update/first-update'
import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

function Rows({
  title,
  items,
}: {
  readonly title: string
  readonly items: ReturnType<typeof readTimeOff>
}) {
  const now = dateOf(useToday())
  if (items.length === 0) return null
  return (
    <View className="gap-1">
      <Text variant="heading">{title}</Text>
      <View accessibilityRole="list" accessibilityLabel={title}>
        {items.map((item) => {
          const { title: name, detail } = describeTimeOff(item, now)
          return (
            <ListRow
              key={item.id}
              testID={`time-off-${item.id}`}
              title={name}
              detail={detail}
              onPress={() => router.push(`/time-off/${item.id}`)}
            />
          )
        })}
      </View>
    </View>
  )
}

/** The Athlete's time off, now and to come, then past, with a way to add more. */
export default function TimeOffScreen() {
  const db = useDatabase()
  const add = () => startChange(db, () => router.push('/time-off/add'))
  const all = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const { current, past } = splitByToday(all, useToday())

  return (
    <Screen title="Time off" back="Home">
      <Text variant="caption">
        Holidays, travel, busy weeks, a bike in for repair, illness and
        injuries. Your plan fits around each one.
      </Text>
      <AfterFirstUpdate what="the time off you saved before">
        {all.length === 0 ? (
          <EmptyState
            title="No time off yet"
            message="Add a holiday, a busy week or an injury, and your plan fits around it."
            action={{ label: 'Add time off', onPress: add }}
          />
        ) : (
          <View className="gap-6">
            <Button testID="add-time-off" label="Add time off" onPress={add} />
            <Rows title="Now and coming up" items={current} />
            <Rows title="Past" items={past} />
          </View>
        )}
      </AfterFirstUpdate>
    </Screen>
  )
}
