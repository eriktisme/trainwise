import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Text as NativeText, Pressable, View } from 'react-native'

import { formatDuration, formatWeekday, keepTogether } from '@/format/format'
import { addDays, dateOf } from '@/plan/days'
import { Movable } from '@/plan/move-board'
import { TYPE_NAMES } from '@/time-off/rules'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import type { Arrival } from './arriving'
import type { NextDay, WeekGlance } from './today'

const dayName = (day: string, today: string) =>
  day === addDays(today, 1) ? 'Tomorrow' : formatWeekday(dateOf(day))

/** "Easy run · 45 min", or a Goal Event's name alone. */
const workoutLine = (
  { title, minutes }: NextDay['workouts'][number],
  between = ' · '
): string =>
  minutes === null ? title : `${title}${between}${formatDuration(minutes * 60)}`

/** Up to three coming days under today, each Workout opening its own screen; a rest day or time off in muted words. */
export function NextDays({
  days,
  today,
  movable = false,
}: {
  readonly days: readonly NextDay[]
  readonly today: string
  /** Whether its Workouts move by a hold, which needs the phone database the gallery lacks. */
  readonly movable?: boolean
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
            movable={movable}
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
  movable,
}: {
  readonly day: NextDay
  readonly name: string
  readonly last: boolean
  readonly movable: boolean
}) {
  const divider = last ? '' : 'border-b border-border'
  if (day.workouts.length === 0) {
    const what = day.away === undefined ? 'Rest' : TYPE_NAMES[day.away]
    return (
      <View
        testID="home-next-day"
        accessible
        accessibilityLabel={`${name}, ${what}`}
        className={`min-h-11 flex-row items-center gap-3 py-3 ${divider}`}
      >
        <DayLine name={name}>
          <Text tone="muted">{what}</Text>
        </DayLine>
      </View>
    )
  }
  // A double day's lines sit closer than its rows do, each still a 44 pt target, so the day reads as one.
  const double = day.workouts.length > 1
  return (
    <View testID="home-next-day" className={double ? `py-0.5 ${divider}` : ''}>
      {day.workouts.map((workout, at) => (
        <NextWorkout
          key={workout.key}
          workout={workout}
          name={name}
          first={at === 0}
          movable={movable}
          className={double ? 'py-1.5' : `py-3 ${divider}`}
        />
      ))}
    </View>
  )
}

/** The day's name in its column, or the same width left blank under it, beside what the day holds. */
function DayLine({
  name,
  children,
}: {
  readonly name: string | undefined
  readonly children: ReactNode
}) {
  return (
    <Stacking>
      {(stacked) => (
        <View
          className={`flex-1 ${stacked ? 'gap-0.5' : 'flex-row items-baseline gap-3'}`}
        >
          {name === undefined ? (
            stacked ? null : (
              <View className="w-24" />
            )
          ) : (
            <Text tone="muted" className={stacked ? '' : 'w-24'}>
              {name}
            </Text>
          )}
          <View className="flex-1">{children}</View>
        </View>
      )}
    </Stacking>
  )
}

/** One Workout of a coming day, opening its own screen, or a Goal Event's forecast. */
function NextWorkout({
  workout,
  name,
  first,
  movable,
  className,
}: {
  readonly workout: NextDay['workouts'][number]
  readonly name: string
  /** Whether it is the day's first, beside which the day's name shows. */
  readonly first: boolean
  readonly movable: boolean
  readonly className: string
}) {
  const { opens, goalEventId } = workout
  const line = workoutLine(workout)
  const open = () =>
    opens === undefined
      ? router.push({
          pathname: '/forecast',
          params: { id: goalEventId ?? '', from: 'Home' },
        })
      : router.push({
          pathname: '/workout/[id]',
          params: { id: opens, from: 'Home' },
        })
  const row = (
    <Pressable
      testID={first ? 'home-next-workout' : 'home-next-also'}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${workoutLine(workout, ', ')}`}
      accessibilityHint={
        opens === undefined ? 'Opens the goal event' : 'Opens the workout'
      }
      onPress={open}
      className={`min-h-11 flex-row items-center gap-3 active:opacity-70 ${className}`}
    >
      <DayLine name={first ? name : undefined}>
        <Text className="font-medium">{keepTogether(line)}</Text>
      </DayLine>
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
  // A Goal Event never moves.
  return opens === undefined || !movable ? (
    row
  ) : (
    <Movable workoutId={opens} from="Home">
      {row}
    </Movable>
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
