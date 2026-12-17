import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { goalEvents } from '@/db/schema'
import { useToday } from '@/time-off/today'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { nextGoalEvent } from './next'
import { readGoalEvents } from './rows'

const TABLES = [goalEvents]

const open = () => router.push('/goal-events?from=Plan')

/**
 * The top of the Plan tab: the next Goal Event and how far off it is, or,
 * with none ahead, a quiet row, so past ones can still be seen and changed.
 * Either opens every Goal Event.
 */
export function NextGoalEvent() {
  const next = nextGoalEvent(useLiveQuery(readGoalEvents, TABLES), useToday())
  if (next === undefined)
    return (
      <Pressable
        testID="goal-events-row"
        accessibilityRole="button"
        accessibilityLabel="Goal events"
        accessibilityHint="Opens your goal events"
        onPress={open}
        className="min-h-11 flex-row items-center gap-3 rounded-2xl border border-border px-4 py-3 active:opacity-70"
      >
        <Text className="flex-1">Goal events</Text>
        <Icon name="forward" size={18} colorClassName="accent-muted" />
      </Pressable>
    )
  return (
    <Pressable
      testID="next-goal-event"
      accessibilityRole="button"
      accessibilityLabel={`Next goal event, ${next.event.name}, ${next.when}`}
      accessibilityHint="Opens your goal events"
      onPress={open}
      className="min-h-11 flex-row items-center gap-3 rounded-2xl border border-border px-4 py-3 active:opacity-70"
    >
      <Icon name="flag" size={20} colorClassName="accent-accent" />
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{next.event.name}</Text>
        <Text variant="caption">{next.when}</Text>
      </View>
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}
