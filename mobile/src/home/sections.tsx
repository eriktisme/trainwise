import { router } from 'expo-router'
import { Text as NativeText, Pressable, View } from 'react-native'

import {
  formatDuration,
  formatWeekday,
  keepTogether,
} from '@/format/format'
import { addDays, dateOf } from '@/plan/days'
import { TYPE_NAMES } from '@/time-off/rules'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import type { Arrival } from './arriving'
import type { NextDay, WeekGlance } from './today'

const dayName = (day: string, today: string) =>
  day === addDays(today, 1) ? 'Tomorrow' : formatWeekday(dateOf(day))

/** "Easy run · 45 min", or a Goal Event's name alone. */
const workoutLine = ({
  title,
  minutes,
}: NextDay['workouts'][number]): string =>
  minutes === null ? title : `${title} · ${formatDuration(minutes * 60)}`

/** Up to three coming days under today, each opening its Workout; a rest day or time off in muted words. */
export function NextDays({
  days,
  today,
}: {
  readonly days: readonly NextDay[]
  readonly today: string
}) {
  if (days.length === 0) return null
  return (
    <View testID="home-next" className="gap-1">
      <Text variant="heading">Next</Text>
      <View>
        {days.map((day, index) => (
          <NextRow
            key={day.day}
            day={day}
            name={dayName(day.day, today)}
            last={index === days.length - 1}
          />
        ))}
      </View>
    </View>
  )
}

function NextRow({
  day,
  name,
  last,
}: {
  readonly day: NextDay
  readonly name: string
  readonly last: boolean
}) {
  const [first] = day.workouts
  const resting = first === undefined
  const what = resting
    ? day.away === undefined
      ? 'Rest'
      : TYPE_NAMES[day.away]
    : day.workouts.map(workoutLine).join(', ')
  const content = (
    <Stacking>
      {(stacked) => (
        <View
          className={`flex-1 ${stacked ? 'gap-0.5' : 'flex-row items-baseline gap-3'}`}
        >
          <Text tone="muted" className={stacked ? '' : 'w-24'}>
            {name}
          </Text>
          {/* Each Workout of a double day on its own line, so none breaks inside another. */}
          <View testID="home-next-what" className="flex-1 gap-0.5">
            {resting ? (
              <Text tone="muted">{what}</Text>
            ) : (
              day.workouts.map((workout) => (
                <Text key={workout.key} className="font-medium">
                  {keepTogether(workoutLine(workout))}
                </Text>
              ))
            )}
          </View>
        </View>
      )}
    </Stacking>
  )
  const row = `min-h-11 flex-row items-center gap-3 py-3 ${last ? '' : 'border-b border-border'}`
  if (resting)
    return (
      <View
        testID="home-next-day"
        accessible
        accessibilityLabel={`${name}, ${what}`}
        className={row}
      >
        {content}
      </View>
    )
  // A double day opens its first Workout, whose screen leads on to the day.
  const open = () =>
    first.opens === undefined
      ? router.push({
          pathname: '/forecast',
          params: { id: first.goalEventId ?? '', from: 'Home' },
        })
      : router.push({
          pathname: '/workout/[id]',
          params: { id: first.opens, from: 'Home' },
        })
  return (
    <Pressable
      testID="home-next-day"
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${what}`}
      accessibilityHint={
        first.opens === undefined ? 'Opens the goal event' : 'Opens the workout'
      }
      onPress={open}
      className={`${row} active:opacity-70`}
    >
      {content}
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}

/** "This week · 3 h 10 of 5 h 30" with a thin bar of the time done, opening the Week. */
export function WeekLine({ glance }: { readonly glance: WeekGlance }) {
  const share =
    glance.plannedSeconds === 0
      ? 0
      : Math.min(1, glance.doneSeconds / glance.plannedSeconds)
  return (
    <Pressable
      testID="home-week"
      accessibilityRole="button"
      accessibilityLabel={`This week, ${glance.caption}${glance.why === undefined ? '' : `. ${glance.why}`}`}
      accessibilityHint="Opens this week's workouts"
      onPress={() =>
        router.push({
          pathname: '/week/[monday]',
          params: { monday: glance.monday, from: 'Home' },
        })
      }
      className="min-h-11 gap-2 py-1 active:opacity-70"
    >
      <View className="flex-row items-center gap-3">
        <Text className="flex-1">
          <Text className="font-semibold">This week</Text>
          <Text tone="muted">{` · ${glance.caption}`}</Text>
        </Text>
        <Icon name="forward" size={18} colorClassName="accent-muted" />
      </View>
      {/* With nothing planned there is nothing to fill, so the bar says nothing. */}
      {glance.plannedSeconds === 0 ? null : (
        <View className="h-1 overflow-hidden rounded-full bg-surface">
          <View
            className="h-1 rounded-full bg-accent"
            style={{ width: `${share * 100}%` }}
          />
        </View>
      )}
      {glance.why === undefined ? null : (
        <Text variant="caption">{glance.why}</Text>
      )}
    </Pressable>
  )
}

/** Home's arriving state: the Import of the Athlete's history, year by year, while it runs. */
export function Arriving({ arrival }: { readonly arrival: Arrival }) {
  const most = Math.max(1, ...arrival.years.map(({ count }) => count))
  const first = arrival.years[0]
  const last = arrival.years.at(-1)
  return (
    <View
      testID="history-arriving"
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      className="gap-2.5 rounded-xl bg-surface px-3.5 py-3"
    >
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text className="font-semibold">Bringing in your history</Text>
        <Text className="font-semibold tabular-nums">{arrival.count}</Text>
      </View>
      {first === undefined || last === undefined ? null : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="gap-1"
        >
          <View className="h-14 flex-row items-end gap-1.5">
            {arrival.years.map(({ year, count, arriving }) => (
              <View
                key={year}
                className={`flex-1 rounded-sm ${arriving ? 'bg-border' : 'bg-accent'}`}
                style={{ height: `${Math.max(8, (100 * count) / most)}%` }}
              />
            ))}
          </View>
          <View className="flex-row justify-between">
            <NativeText className="font-sans text-xs text-muted">
              {first.year}
            </NativeText>
            <NativeText className="font-sans text-xs text-muted">
              {last.year}
            </NativeText>
          </View>
        </View>
      )}
      <Text variant="caption">{arrival.caption}</Text>
    </View>
  )
}
