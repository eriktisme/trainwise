import { router } from 'expo-router'
import { Text as NativeText, Pressable, View } from 'react-native'

import type { ActivityFacts } from '@/activities/detail'
import { type TimedActivity, weeklyHours } from '@/analytics/hours'
import { WeekBar } from '@/charts/week-bar'
import { conditionOf } from '@/condition/condition'
import { conditionTiles, describeForm } from '@/condition/describe'
import {
  LOADS_PENDING,
  readTraining,
  TRAINING_TABLES,
} from '@/condition/training'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents } from '@/db/schema'
import { readGoalEvents } from '@/goal-events/rows'
import { formatDuration, formatRecentDay } from '@/format/format'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Stat, StatGrid } from '@/ui/stat'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import type { Arrival } from './arriving'
import { upcomingGoalEvents } from './goal-events'
import type { GlanceDay, WeekGlance } from './today'
import { lastActivityNote, lastActivityStats, seeLabel } from './last-activity'

type HomeActivity = ActivityFacts & {
  readonly id: string
  readonly name: string
}

/** The newest Activity, with its numbers and the way into it. */
export function LastActivity({
  activity,
  all,
  today,
}: {
  readonly activity: HomeActivity
  readonly all: readonly HomeActivity[]
  readonly today: Date
}) {
  const note = lastActivityNote(activity, all, today)
  return (
    <Card>
      <View testID="last-activity" className="gap-3">
        <Text variant="caption">
          {`Last activity · ${formatRecentDay(activity.startedAt, today)}`}
        </Text>
        <NativeText
          accessibilityRole="header"
          className="font-sans text-2xl font-bold text-foreground"
        >
          {activity.name}
        </NativeText>
        <Stacking>
          {(stacked) => (
            <View className="flex-row flex-wrap gap-x-2 gap-y-3">
              {lastActivityStats(activity).map(({ label, value }) => (
                <View
                  key={label}
                  accessible
                  accessibilityLabel={`${label}, ${value}`}
                  // At the largest sizes each number gets the width, so none breaks mid-number.
                  className={`gap-0.5 ${stacked ? 'w-full' : 'min-w-24 flex-1'}`}
                >
                  <NativeText className="font-sans text-xl font-semibold text-foreground">
                    {value}
                  </NativeText>
                  <NativeText className="font-sans text-xs text-muted">
                    {label}
                  </NativeText>
                </View>
              ))}
            </View>
          )}
        </Stacking>
        {note === undefined ? null : <Text variant="caption">{note}</Text>}
        <Button
          testID="see-last-activity"
          variant="outline"
          label={seeLabel(activity.sport)}
          onPress={() => router.push(`/activity/${activity.id}`)}
        />
      </View>
    </Card>
  )
}

/** Time trained so far this week, split by Sport, and with a plan, each day's Workouts at a glance. */
export function ThisWeek({
  all,
  today,
  glance,
}: {
  readonly all: readonly HomeActivity[]
  readonly today: Date
  readonly glance?: WeekGlance<TimedActivity>
}) {
  // With a plan, the bar holds what the caption counts, so the two never disagree.
  const [week] = weeklyHours(glance?.trained ?? all, 1, today)
  if (week === undefined) return null
  const caption =
    glance !== undefined
      ? glance.caption
      : week.total === 0
        ? 'Nothing yet'
        : `${formatDuration(week.total)} so far`
  const body = (
    <>
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text variant="heading">This week</Text>
          <Text testID="this-week-done" variant="caption">
            {caption}
          </Text>
        </View>
        {glance === undefined ? null : (
          <Icon name="forward" size={18} colorClassName="accent-muted" />
        )}
      </View>
      {glance === undefined ? null : <DayMarks days={glance.days} />}
      {glance?.why === undefined ? null : (
        <Text testID="this-week-why" variant="caption">
          {glance.why}
        </Text>
      )}
      {/* An empty bar says nothing a caption has not. */}
      {week.total === 0 && (glance?.plannedSeconds ?? 0) === 0 ? null : (
        <WeekBar week={week} of={glance?.plannedSeconds} />
      )}
    </>
  )
  // Without a plan there is no Week to open.
  if (glance === undefined)
    return (
      <View testID="this-week" className="gap-2.5">
        {body}
      </View>
    )
  const [first] = glance.days
  return (
    <Pressable
      testID="this-week"
      accessibilityRole="button"
      accessibilityLabel={`This week, ${caption}. ${glance.why === undefined ? '' : `${glance.why} `}${glance.days.map(({ spoken }) => spoken).join('. ')}`}
      accessibilityHint="Opens this week's workouts in Plan"
      onPress={() =>
        router.navigate({
          pathname: '/plan',
          params: { week: first?.day, at: String(Date.now()) },
        })
      }
      className="gap-2.5 active:opacity-70"
    >
      {body}
    </Pressable>
  )
}

const MARK_BOXES = {
  done: 'bg-foreground',
  missed: 'border border-caution',
  planned: 'border border-border',
  rest: '',
  outside: '',
} as const

// Each mark has its own shape, so none is told by colour alone.
function DayMark({ day }: { readonly day: GlanceDay }) {
  const ring = day.isToday ? 'border-2 border-accent' : MARK_BOXES[day.mark]
  return (
    <View
      className={`size-8 items-center justify-center rounded-full ${day.mark === 'done' ? MARK_BOXES.done : ring}`}
    >
      {day.mark === 'done' ? (
        <Icon
          name="check"
          size={16}
          most={1}
          colorClassName="accent-background"
        />
      ) : day.mark === 'missed' ? (
        <Icon name="cross" size={14} most={1} colorClassName="accent-caution" />
      ) : day.mark === 'rest' ? (
        <View className="h-0.5 w-2.5 rounded-full bg-border" />
      ) : day.isToday ? (
        <View className="size-1.5 rounded-full bg-accent" />
      ) : null}
    </View>
  )
}

function DayMarks({ days }: { readonly days: readonly GlanceDay[] }) {
  return (
    <View
      testID="week-glance"
      accessible
      accessibilityLabel={days.map(({ spoken }) => spoken).join('. ')}
      className="flex-row justify-between"
    >
      {days.map((day) => (
        <View key={day.day} className="items-center gap-1">
          <NativeText
            className={`font-sans text-xs ${day.isToday ? 'font-semibold text-accent' : 'text-muted'}`}
          >
            {day.letter}
          </NativeText>
          <DayMark day={day} />
        </View>
      ))}
    </View>
  )
}

/** Fitness, Fatigue and Form today, and what Form means. */
export function Condition({ today }: { readonly today: Date }) {
  const days = conditionOf(useLiveQuery(readTraining, TRAINING_TABLES), today)
  const tiles = days === undefined ? undefined : conditionTiles(days)
  const now = days?.at(-1)
  if (days !== undefined && (tiles === undefined || now === undefined))
    return null
  return (
    <View testID="condition" className="gap-2.5">
      <Text variant="heading">Fitness and fatigue</Text>
      {tiles === undefined || now === undefined ? (
        <Text testID="loads-pending" variant="caption">
          {LOADS_PENDING}
        </Text>
      ) : (
        <>
          <StatGrid columns={3}>
            {tiles.map((tile) => (
              <Stat key={tile.label} {...tile} />
            ))}
          </StatGrid>
          <Text variant="caption">{describeForm(now)}</Text>
        </>
      )}
    </View>
  )
}

const GOAL_EVENT_TABLES = [goalEvents]

/** The Goal Events still ahead, soonest first, each opening its Forecast, and the way to all of them. */
export function GoalEvents({ today }: { readonly today: Date }) {
  const upcoming = upcomingGoalEvents(
    useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES),
    today
  )
  return (
    <View testID="home-goal-events" className="gap-1">
      <Text variant="heading">Goal events</Text>
      {upcoming.length === 0 ? (
        <Text variant="caption">
          Add the event you are training for, and your season plan is built
          around it.
        </Text>
      ) : (
        <View>
          {upcoming.map((event) => (
            <ListRow
              key={event.id}
              testID="home-goal-event"
              title={event.name}
              detail={`Priority ${event.priority}`}
              value={event.when}
              onPress={() =>
                router.push({
                  pathname: '/forecast',
                  params: { id: event.id, from: 'Home' },
                })
              }
            />
          ))}
        </View>
      )}
      {/* Until the Plan tab turns on in Stage 2, Home is where Goal Events are reached. */}
      <Button
        testID="goal-events-link"
        variant="plain"
        label={upcoming.length === 0 ? 'Add a goal event' : 'All goal events'}
        onPress={() => router.push('/goal-events')}
      />
    </View>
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
