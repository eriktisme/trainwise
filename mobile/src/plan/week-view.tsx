import type { Availability } from '@repo/contracts'
import { router } from 'expo-router'
import {
  Pressable,
  Text as NativeText,
  useWindowDimensions,
  View,
} from 'react-native'

import { formatDuration } from '@/format/format'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { stacks } from '@/ui/layout'
import { SPORT_FILLS } from '@/ui/sport'
import { Text } from '@/ui/text'

import type { GoalEventFacts } from './season'
import {
  daysOf,
  describeAvailability,
  describeShares,
  hasBegun,
  loadShares,
  seasonPlace,
  type SeasonSpan,
  type SeasonWeek,
  type WeekDay,
  type WeekTrack,
  weekSpan,
  weekTotals,
} from './week'
import { spokenDetail } from './workout'

const STATUS_WORDS = { today: 'Today', done: 'Done', missed: 'Missed' }
const BACK_LABELS = {
  before: 'Back to the first week',
  during: 'Back to this week',
  over: 'Back to the last week',
}
const OUTSIDE_WORDS = {
  before: 'Before your plan starts',
  over: 'After your plan ends',
}
const STATUS_TONES = {
  today: 'text-accent',
  done: 'text-positive',
  missed: 'text-caution',
}

function Step({
  label,
  icon,
  disabled,
  onPress,
}: {
  readonly label: string
  readonly icon: 'back' | 'forward'
  readonly disabled: boolean
  readonly onPress: () => void
}) {
  return (
    <Pressable
      testID={icon === 'back' ? 'previous-week' : 'next-week'}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`size-11 items-center justify-center ${disabled ? 'opacity-30' : 'active:opacity-70'}`}
    >
      <Icon
        name={icon}
        className="size-4.5"
        colorClassName="accent-foreground"
      />
    </Pressable>
  )
}

function Waiting({
  activity,
}: {
  readonly activity: WeekDay['waiting'][number]
}) {
  return (
    <Pressable
      testID="waiting-activity"
      accessibilityRole="button"
      accessibilityLabel={`${activity.title}, ${activity.detail}, matched nothing in your plan`}
      accessibilityHint="Say what it was"
      onPress={() => router.push(`/activity/${activity.id}?from=Plan`)}
      className="min-h-11 flex-row flex-wrap items-center gap-x-2 active:opacity-70"
    >
      <View className={`size-2 rounded-full ${SPORT_FILLS[activity.sport]}`} />
      <View className="flex-1">
        <Text className="font-medium">{activity.title}</Text>
        <Text variant="caption">{`${activity.detail} · not in the plan`}</Text>
      </View>
      <View className="flex-row items-center gap-0.5">
        <NativeText className="font-sans text-xs font-semibold text-accent">
          What was it?
        </NativeText>
        <Icon
          name="forward"
          className="size-3.5"
          colorClassName="accent-accent"
        />
      </View>
    </Pressable>
  )
}

function Day({ day }: { readonly day: WeekDay }) {
  const { fontScale } = useWindowDimensions()
  const stacked = stacks(fontScale)
  const spoken = [
    `${day.longWeekday} ${day.date}${day.isToday ? ', today' : ''}`,
    ...(day.workouts.length === 0
      ? [
          day.waiting.length > 0
            ? 'Nothing planned'
            : day.place === 'during'
              ? 'Rest'
              : OUTSIDE_WORDS[day.place],
        ]
      : day.workouts.map((workout) =>
          [
            workout.title,
            spokenDetail(workout.detail),
            ...workout.exercises.map(({ text }) => spokenDetail(text)),
            workout.status === undefined || workout.status === 'today'
              ? ''
              : STATUS_WORDS[workout.status],
          ]
            .filter((part) => part !== '')
            .join(', ')
        )),
  ].join('. ')
  return (
    <View
      testID={day.isToday ? 'plan-today' : 'plan-day'}
      className={`gap-x-3 gap-y-1 border-b border-border py-2.5 ${stacked ? '' : 'flex-row'}`}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={stacked ? 'flex-row items-baseline gap-2' : 'w-9'}
      >
        <NativeText
          className={`font-sans text-base font-bold ${day.isToday ? 'text-accent' : 'text-foreground'}`}
        >
          {day.weekday}
        </NativeText>
        <Text variant="caption">{String(day.date)}</Text>
      </View>
      <View className="flex-1 gap-2">
        <View accessible accessibilityLabel={spoken} className="gap-2">
          {day.workouts.length === 0 ? (
            day.waiting.length > 0 ? null : (
              <View className="flex-row items-center gap-2">
                <View
                  className={`size-2 rounded-full ${day.place === 'during' ? 'bg-border' : 'border border-border'}`}
                />
                <View className="flex-1">
                  <Text
                    tone="muted"
                    className={
                      day.place === 'during' ? 'font-medium' : 'italic'
                    }
                  >
                    {day.place === 'during' ? 'Rest' : OUTSIDE_WORDS[day.place]}
                  </Text>
                </View>
              </View>
            )
          ) : (
            day.workouts.map((workout) => (
              <View
                key={workout.key}
                testID={
                  workout.status === undefined
                    ? undefined
                    : `workout-${workout.status}-${workout.sport}`
                }
                className="gap-1.5"
              >
                <View className="flex-row items-center gap-x-2">
                  <View
                    className={`size-2 rounded-full ${SPORT_FILLS[workout.sport]}`}
                  />
                  <View
                    className={`flex-1 gap-x-2 ${stacked ? '' : 'flex-row items-center'}`}
                  >
                    <View className={stacked ? '' : 'flex-1'}>
                      <Text className="font-medium">{workout.title}</Text>
                      <Text variant="caption">{workout.detail}</Text>
                    </View>
                    {workout.status === undefined ? null : (
                      <NativeText
                        className={`font-sans text-xs font-semibold ${STATUS_TONES[workout.status]}`}
                      >
                        {STATUS_WORDS[workout.status]}
                      </NativeText>
                    )}
                  </View>
                </View>
                {workout.exercises.length === 0 ? null : (
                  // Under the title, past the dot, so the dot and status stay beside the title.
                  <View className="ml-4 gap-0.5">
                    {workout.exercises.map(({ key, text }) => (
                      <Text key={key} variant="caption">
                        {text}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
            ))
          )}
        </View>
        {day.waiting.map((activity) => (
          <Waiting key={activity.id} activity={activity} />
        ))}
      </View>
    </View>
  )
}

/** One Week of the season, day by day, with its load by Sport, and the way to the Weeks either side. */
export function WeekView({
  week,
  isFirst,
  isLast,
  isThisWeek,
  onStep,
  goalEvents,
  done,
  availability,
  season,
  track,
  watch,
  today,
}: {
  readonly week: SeasonWeek
  readonly isFirst: boolean
  readonly isLast: boolean
  /** Whether this is the Week the view opens on: today's, or the nearest one outside the season. */
  readonly isThisWeek: boolean
  readonly season: SeasonSpan
  readonly track: WeekTrack
  /** How the coming week stands on the watch, for the current plan only; a Draft is never sent. */
  readonly watch: string | undefined
  readonly onStep: (step: 'previous' | 'next' | 'today') => void
  readonly goalEvents: readonly GoalEventFacts[]
  /** Seconds trained in the Week so far. */
  readonly done: number
  readonly availability: Availability | undefined
  readonly today: string
}) {
  const { fontScale } = useWindowDimensions()
  const stacked = stacks(fontScale)
  const shares = loadShares(week.workouts)
  const span = weekSpan(week, today)
  const place = `${week.phase} · week ${week.number} of ${week.of}`
  return (
    <View testID="plan-week" className="gap-4">
      <View className="gap-1">
        <View className="flex-row items-center justify-between">
          <Step
            label="Previous week"
            icon="back"
            disabled={isFirst}
            onPress={() => onStep('previous')}
          />
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={`${span}. ${place}`}
            className="flex-1 items-center"
          >
            <Text testID="week-span" className="text-center font-semibold">
              {span}
            </Text>
            <Text variant="caption" className="text-center">
              {place}
            </Text>
          </View>
          <Step
            label="Next week"
            icon="forward"
            disabled={isLast}
            onPress={() => onStep('next')}
          />
        </View>
        {isThisWeek ? null : (
          <View className="items-center">
            <Button
              testID="this-week"
              variant="plain"
              label={BACK_LABELS[seasonPlace(season, today)]}
              onPress={() => onStep('today')}
            />
          </View>
        )}
      </View>

      <View testID="week-load" className="gap-1.5">
        <View className="flex-row flex-wrap justify-between gap-x-2">
          <Text className="font-semibold">{weekTotals(week)}</Text>
          {hasBegun(week, today) ? (
            <Text variant="caption">{`${formatDuration(done)} done`}</Text>
          ) : null}
        </View>
        {shares.length === 0 ? null : (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="h-2 flex-row gap-0.5 overflow-hidden rounded-full"
          >
            {shares.map(({ sport, percent }) => (
              <View
                key={sport}
                className={SPORT_FILLS[sport]}
                style={{ flex: percent }}
              />
            ))}
          </View>
        )}
        <Text variant="caption">{describeShares(shares)}</Text>
      </View>

      <View>
        {daysOf(week, goalEvents, today, season, track).map((day) => (
          <Day key={day.day} day={day} />
        ))}
      </View>

      {watch === undefined ? null : (
        <Pressable
          testID="open-watch"
          accessibilityRole="button"
          accessibilityLabel={`On your watch, ${watch}`}
          onPress={() => router.push('/watch')}
          className="min-h-11 flex-row items-center gap-3 rounded-xl bg-surface px-3.5 py-3 active:opacity-70"
        >
          <View className="flex-1 gap-0.5">
            <Text className="font-semibold">On your watch</Text>
            <Text variant="caption">{watch}</Text>
          </View>
          <Icon
            name="forward"
            className="size-4.5"
            colorClassName="accent-muted"
          />
        </Pressable>
      )}

      <Pressable
        testID="edit-availability"
        accessibilityRole="button"
        accessibilityLabel={`Your availability, ${availability === undefined ? 'not set' : describeAvailability(availability)}. Edit`}
        onPress={() => router.push('/availability')}
        // Stacked at large text, so Edit never squeezes the heading into breaking mid-word.
        className={`min-h-11 rounded-xl bg-surface px-3.5 py-3 active:opacity-70 ${stacked ? 'gap-1' : 'flex-row items-center gap-3'}`}
      >
        <View className={`gap-0.5 ${stacked ? '' : 'flex-1'}`}>
          <Text className="font-semibold">Your availability</Text>
          <Text variant="caption">
            {availability === undefined
              ? 'Not set yet'
              : describeAvailability(availability)}
          </Text>
        </View>
        <NativeText className="font-sans text-md font-medium text-accent">
          Edit
        </NativeText>
      </Pressable>
    </View>
  )
}
