import type { Availability } from '@repo/contracts'
import { router } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { formatDuration } from '@/format/format'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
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
  type DayWorkout,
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
      <Icon name={icon} size={18} colorClassName="accent-foreground" />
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
        <Icon name="forward" size={14} colorClassName="accent-accent" />
      </View>
    </Pressable>
  )
}

const spokenWorkout = (workout: DayWorkout): string =>
  [
    workout.title,
    spokenDetail(workout.detail),
    ...workout.exercises.map(({ text }) => spokenDetail(text)),
    workout.status === undefined || workout.status === 'today'
      ? ''
      : STATUS_WORDS[workout.status],
    workout.missedNote ?? '',
  ]
    .filter((part) => part !== '')
    .join(', ')

function WorkoutLine({
  workout,
  stacked,
}: {
  readonly workout: DayWorkout
  readonly stacked: boolean
}) {
  const status =
    workout.status === undefined ? null : (
      <NativeText
        className={`font-sans text-xs font-semibold ${STATUS_TONES[workout.status]}`}
      >
        {STATUS_WORDS[workout.status]}
      </NativeText>
    )
  return (
    <View
      testID={
        workout.status === undefined
          ? undefined
          : `workout-${workout.status}-${workout.sport}`
      }
      className="flex-1 gap-0.5"
    >
      {/* The dot sits beside the title alone, so it stays there however tall the rest grows. */}
      <View className="flex-row items-center gap-x-2">
        <View className={`size-2 rounded-full ${SPORT_FILLS[workout.sport]}`} />
        <Text className="flex-1 font-medium">{workout.title}</Text>
        {stacked ? null : status}
      </View>
      <View className="ml-4 gap-0.5">
        <Text variant="caption">{workout.detail}</Text>
        {workout.missedNote === undefined ? null : (
          <Text variant="caption">{workout.missedNote}</Text>
        )}
        {workout.exercises.map(({ key, parts }) => (
          // Each part wraps as a whole with its dot behind it, so no line starts with a dot or holds one alone.
          <View key={key} className="flex-row flex-wrap gap-x-1">
            {parts.map((part, at) => (
              <Text key={part} variant="caption">
                {at === parts.length - 1 ? part : `${part}\u00a0·`}
              </Text>
            ))}
          </View>
        ))}
        {/* At the largest text sizes the status goes under the detail, so the title keeps the width. */}
        {stacked ? status : null}
      </View>
    </View>
  )
}

function Change({
  id,
  title,
  stacked,
}: {
  readonly id: string
  readonly title: string
  readonly stacked: boolean
}) {
  return (
    <Pressable
      testID="week-change"
      accessibilityRole="button"
      accessibilityLabel={`Change ${title}`}
      onPress={() => router.push(`/change-workout/${id}?from=Plan`)}
      // Stacked, it lines up with the Workout's detail rather than its dot.
      className={`min-h-11 justify-center self-start active:opacity-70 ${stacked ? 'ml-4' : ''}`}
    >
      <View className="rounded-lg border border-border px-2.5 py-1.5">
        <NativeText className="font-sans text-xs font-semibold text-foreground">
          Change
        </NativeText>
      </View>
    </Pressable>
  )
}

function Day({
  day,
  versionId,
  changeable,
}: {
  readonly day: WeekDay
  readonly versionId: string
  readonly changeable: ReadonlySet<string>
}) {
  const when = `${day.longWeekday} ${day.date}${day.isToday ? ', today' : ''}`
  const rest = day.workouts.length === 0
  const restWords =
    day.waiting.length > 0
      ? 'Nothing planned'
      : day.place === 'during'
        ? 'Rest'
        : OUTSIDE_WORDS[day.place]
  return (
    <Stacking>
      {(stacked) => (
        <View
          testID={day.isToday ? 'plan-today' : 'plan-day'}
          className={`gap-x-3 gap-y-1 border-b border-border py-2.5 ${stacked ? '' : 'flex-row'}`}
        >
          {/* A day with nothing planned reads as one line; a day with Workouts lets each one open on its own. */}
          <View
            accessible
            accessibilityLabel={rest ? `${when}. ${restWords}` : when}
            className={`gap-x-3 ${stacked ? '' : 'flex-row'} ${rest && !stacked ? 'flex-1' : ''}`}
          >
            <View
              className={
                stacked ? 'flex-row items-baseline gap-2' : 'w-9 pt-0.5'
              }
            >
              <NativeText
                className={`font-sans text-base font-bold ${day.isToday ? 'text-accent' : 'text-foreground'}`}
              >
                {day.weekday}
              </NativeText>
              <Text variant="caption">{String(day.date)}</Text>
            </View>
            {rest && day.waiting.length === 0 ? (
              <View className="flex-1 flex-row items-center gap-2">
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
            ) : null}
          </View>
          {rest && day.waiting.length === 0 ? null : (
            <View className="flex-1 gap-2">
              {day.workouts.map((workout) => {
                const id = workout.opens
                return id === undefined ? (
                  <View
                    key={workout.key}
                    accessible
                    accessibilityLabel={spokenWorkout(workout)}
                    className="min-h-11 flex-row items-center gap-x-2"
                  >
                    <WorkoutLine workout={workout} stacked={stacked} />
                  </View>
                ) : (
                  // At the largest text sizes Change goes under the Workout, so the title keeps the width.
                  <View
                    key={workout.key}
                    className={`gap-x-2 ${stacked ? '' : 'flex-row items-center'}`}
                  >
                    <Pressable
                      testID="week-workout"
                      accessibilityRole="button"
                      accessibilityLabel={spokenWorkout(workout)}
                      accessibilityHint="Opens the workout"
                      onPress={() =>
                        router.push({
                          pathname: '/workout/[id]',
                          params: { id, version: versionId },
                        })
                      }
                      className={`min-h-11 flex-row items-center gap-x-2 active:opacity-70 ${stacked ? '' : 'flex-1'}`}
                    >
                      <WorkoutLine workout={workout} stacked={stacked} />
                      <Icon
                        name="forward"
                        size={16}
                        colorClassName="accent-muted"
                      />
                    </Pressable>
                    {changeable.has(id) ? (
                      <Change id={id} title={workout.title} stacked={stacked} />
                    ) : null}
                  </View>
                )
              })}
              {day.waiting.map((activity) => (
                <Waiting key={activity.id} activity={activity} />
              ))}
            </View>
          )}
        </View>
      )}
    </Stacking>
  )
}

/** One Week of the season, day by day, with its load by Sport, and the way to the Weeks either side. */
export function WeekView({
  week,
  changeable,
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
  versionId,
  notes,
}: {
  readonly week: SeasonWeek
  /** Why the Week holds what it does, such as a long workout left out, one sentence each. */
  readonly notes: readonly string[]
  /** The Workouts of the Week that can still change by hand, by ID. */
  readonly changeable: ReadonlySet<string>
  /** The Version the Week comes from, which a Workout it opens names. */
  readonly versionId: string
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
  const shares = loadShares(week.workouts)
  const span = weekSpan(week, today)
  const place = `${week.phase} · week ${week.number} of ${week.of}`
  return (
    <Stacking>
      {(stacked) => (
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
            {notes.map((note) => (
              <Text key={note} testID="week-note" variant="caption">
                {note}
              </Text>
            ))}
          </View>

          <View>
            {daysOf(week, goalEvents, today, season, track).map((day) => (
              <Day
                key={day.day}
                day={day}
                versionId={versionId}
                changeable={changeable}
              />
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
              <Icon name="forward" size={18} colorClassName="accent-muted" />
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
      )}
    </Stacking>
  )
}
