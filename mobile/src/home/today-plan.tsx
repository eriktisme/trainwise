import { router } from 'expo-router'
import type { ReactNode } from 'react'
import Animated from 'react-native-reanimated'
import { Pressable, Text as NativeText, View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents, updateState, workoutDeliveries } from '@/db/schema'
import { formatDay, formatLongDay } from '@/format/format'
import { type GoalEventLine, goalEventLine } from '@/forecast/goal-event-line'
import { GoalEventLineView } from '@/forecast/goal-event-line-view'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import type { Sport } from '@/ui/sport'
import { readGoalEvents } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'
import {
  DRAFTING_TABLES,
  isDrafting,
  MISSED_TABLES,
  readMissed,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { spokenDetail } from '@/plan/workout'
import {
  type SharedSteps,
  stepsOf,
  type WatchLine,
  watchLine,
  whyInBrief,
  whyThisWorkout,
} from '@/plan/workout-detail'
import { canSend } from '@/plan/watch'
import { reasonsOfWorkout, TIME_OFF_WHY } from '@/plan/workout-reasons'
import { IntensityStrip, Watch } from '@/plan/workout-view'
import { useIntervals } from '@/providers/intervals'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { TYPE_NAMES } from '@/time-off/rules'
import { updateNow } from '@/update/background'
import { useLanded } from '@/update/landed'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Icon } from '@/ui/icon'
import { settleIn, useReduceMotion } from '@/ui/motion'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

import {
  homePlanOf,
  type TodayWorkout,
  todayOf,
  todayPlannedOf,
  weekGlance,
} from './today'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const readDeliveries = (db: Database) =>
  db.select().from(workoutDeliveries).all()

const UPDATE_TABLES = [updateState]
const DELIVERY_TABLES = [workoutDeliveries]
const GOAL_EVENT_TABLES = [goalEvents]

/** An Activity as far as the plan needs it: when, how long, which Workout it carried out, and what the Athlete said it was. */
export interface Trained {
  readonly id: string
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly workoutId: string | null
  readonly match: { readonly status: string } | null
}

const toPlan = () => router.navigate('/plan')

/** What Home shows of the Season Plan: today, and this Week at a glance, read once for both. */
export const useHomePlan = (today: string, trained: readonly Trained[]) => {
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const drafting = useLiveQuery(isDrafting, DRAFTING_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const home = homePlanOf(plans, drafting)
  if (home.kind !== 'plan') return { home, day: undefined, glance: undefined }
  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  const facts = events.map(({ id, name, priority }) => ({ id, name, priority }))
  const track = { done, missed }
  return {
    home,
    day: todayOf(home.current, facts, today, track),
    glance: weekGlance(home.current, facts, today, track, trained, timeOff),
  }
}

type HomePlanView = ReturnType<typeof useHomePlan>

/** What today holds in the current Season Plan, for Readiness to advise only on training there is. */
export const useTodayPlanned = (today: string) =>
  todayPlannedOf(
    useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES).current,
    today
  )

/** Home's today slot: today's Workout and why, or what stands before there is one. */
export function TodayPlan({
  plan: { home, day },
  today,
  trained,
}: {
  readonly plan: HomePlanView
  readonly today: string
  readonly trained: readonly Trained[]
}) {
  const db = useDatabase()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const deliveries = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const { state: intervals } = useIntervals()
  const retry = () => void updateNow(db)

  if (home.kind === 'drafting')
    return (
      <View testID="home-drafting" className="gap-1">
        <LoadingState label="Drafting your season plan" />
        <Text variant="caption">
          Today's workout shows here once you accept it.
        </Text>
      </View>
    )
  if (home.kind === 'draft')
    return (
      <View
        testID="home-draft"
        className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
      >
        <View className="gap-1">
          <Text variant="heading">Your first season plan is ready</Text>
          <Text variant="caption" tone="foreground">
            Look through it and accept it, and today's workout shows here.
          </Text>
        </View>
        <Button
          testID="home-look-at-draft"
          label="Look at your plan"
          onPress={toPlan}
        />
      </View>
    )
  if (home.kind === 'no-plan') {
    const state = screenState(false, update)
    if (state === 'loading')
      return <LoadingState label="Bringing in your season plan" />
    if (state === 'offline')
      return (
        <ErrorState
          title="No signal yet"
          message="TrainWise needs signal once to bring in your season plan. After that it stays on this phone."
          onRetry={retry}
        />
      )
    if (state === 'failed')
      return (
        <ErrorState
          title="Your season plan did not come in"
          message="TrainWise could not reach its server. Trying again usually works."
          onRetry={retry}
        />
      )
    return (
      <View testID="home-no-plan">
        <EmptyState
          title="No plan yet"
          message="TrainWise drafts your season from your goal events and when you can train. Once you accept it, today's workout shows here."
          action={{ label: 'Plan my season', onPress: toPlan }}
        />
      </View>
    )
  }

  if (day === undefined) return null
  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  // Time off over today, so a day off while injured never reads as a rest day.
  const away = timeOff.find(
    ({ startsOn, endsOn }) =>
      startsOn <= today && (endsOn === null || endsOn >= today)
  )
  return (
    <View className="gap-3">
      {day.kind === 'training' ? (
        day.workouts.map((workout, at) => (
          <WorkoutCard
            key={workout.key}
            workout={workout}
            version={home.current}
            why={whyInBrief(
              whyThisWorkout(workout.planned, day.week, home.current.reasons, {
                goalEvents: events,
                timeOff,
                today,
              })
            )}
            goal={goalEventLine(
              {
                date: workout.planned.date,
                reasons: reasonsOfWorkout(
                  workout.planned,
                  home.current.reasons ?? []
                ),
              },
              {
                goalEvents: events,
                forecasts,
                phases: home.current.phases,
                today,
              }
            )}
            of={
              day.workouts.length > 1
                ? `${at + 1} of ${day.workouts.length}`
                : undefined
            }
            activity={trained.find(
              ({ workoutId }) =>
                workoutId !== null && workoutId === workout.planned.id
            )}
            watch={watchLine(
              workout.planned,
              deliveries.find(
                ({ workoutId }) => workoutId === workout.planned.id
              ),
              {
                today,
                done,
                connected: canSend(intervals.status),
              }
            )}
          />
        ))
      ) : day.kind === 'rest' ? (
        <Quiet
          testID="home-rest"
          eyebrow={away === undefined ? 'Rest day' : TYPE_NAMES[away.type]}
          title="Nothing planned today"
          message={[
            away === undefined
              ? 'Rest is when your body absorbs the training.'
              : TIME_OFF_WHY[away.type],
            day.next === undefined
              ? ''
              : ` Next: ${formatDay(dateOf(day.next.day), dateOf(today))}, ${day.next.title}.`,
          ].join('')}
        />
      ) : day.kind === 'before' ? (
        <Quiet
          testID="home-before"
          eyebrow="Season plan"
          title={`Your plan starts ${formatLongDay(dateOf(day.startsOn), dateOf(today))}`}
          message="Until then, train as you like. Your first workout shows here on the day."
        />
      ) : (
        <Quiet
          testID="home-over"
          eyebrow="Season plan"
          title="Your season is over"
          message={`It ended ${formatLongDay(dateOf(day.endsOn), dateOf(today))}. Draft your next one on the Plan tab.`}
          action="Go to your plan"
        />
      )}
      {home.draftWaiting ? (
        <Pressable
          testID="home-draft-waiting"
          accessibilityRole="button"
          accessibilityLabel="A new draft of your plan waits for you. Look at it and accept it on the Plan tab"
          onPress={toPlan}
          className="min-h-11 flex-row items-center gap-3 rounded-xl bg-accent-soft px-3.5 py-3 active:opacity-70"
        >
          <View className="flex-1 gap-0.5">
            <Text className="font-semibold">A new draft waits for you</Text>
            <Text variant="caption">Look at it and accept it</Text>
          </View>
          <Icon name="forward" size={18} colorClassName="accent-foreground" />
        </Pressable>
      ) : null}
    </View>
  )
}

function Quiet({
  testID,
  eyebrow,
  title,
  message,
  action,
}: {
  readonly testID: string
  readonly eyebrow: string
  readonly title: string
  readonly message: string
  readonly action?: string
}) {
  return (
    <Card>
      <View testID={testID} className="gap-2">
        <Text variant="caption">{eyebrow}</Text>
        <NativeText
          accessibilityRole="header"
          className="font-sans text-xl font-bold text-foreground"
        >
          {title}
        </NativeText>
        <Text variant="caption" tone="foreground">
          {message}
        </Text>
      </View>
      {action === undefined ? null : <Button label={action} onPress={toPlan} />}
    </Card>
  )
}

const MARKS = {
  done: {
    icon: 'check',
    words: 'Done',
    tone: 'text-positive',
    color: 'accent-positive',
  },
  missed: {
    icon: 'caution',
    words: 'Missed',
    tone: 'text-caution',
    color: 'accent-caution',
  },
} as const

/** Settles the Done check in when the Workout landed while the app was open, and holds it still otherwise. */
function LandingIcon({
  workoutId,
  done,
  children,
}: {
  readonly workoutId: string | undefined
  readonly done: boolean
  readonly children: ReactNode
}) {
  const landed = useLanded(workoutId)
  const still = useReduceMotion()
  return (
    <Animated.View style={done && landed ? settleIn(still) : undefined}>
      {children}
    </Animated.View>
  )
}

function WorkoutCard({
  workout,
  version,
  why,
  goal,
  of,
  activity,
  watch,
}: {
  readonly workout: TodayWorkout
  /** The Season Plan it is in, which holds its steps. */
  readonly version: SharedSteps
  /** Why it is planned, or undefined when nothing can be said. */
  readonly why: string | undefined
  /** Which Goal Event it is for and how the current Phase moved its range, when there is one to say. */
  readonly goal: GoalEventLine | undefined
  /** "1 of 2" on a double day. */
  readonly of: string | undefined
  /** The Activity that carried it out, once one has. */
  readonly activity: Trained | undefined
  /** Whether it is on the watch, or undefined once it is done or never goes there. */
  readonly watch: WatchLine | undefined
}) {
  const eyebrow =
    of === undefined ? workout.detail : `${of} · ${workout.detail}`
  const { planned, opens } = workout
  const steps = stepsOf(planned, version)
  const open = () =>
    opens === undefined
      ? router.push({
          pathname: '/forecast',
          params: { id: planned.goalEventId ?? '', from: 'Home' },
        })
      : router.push({
          pathname: '/workout/[id]',
          params: { id: opens, from: 'Home' },
        })
  const mark =
    workout.status === 'done' || workout.status === 'missed'
      ? MARKS[workout.status]
      : undefined
  return (
    <Card>
      <View testID="home-today" className="gap-3">
        <View className="gap-1">
          <Text
            testID="home-today-detail"
            variant="caption"
            accessibilityLabel={spokenDetail(eyebrow)}
          >
            {eyebrow}
          </Text>
          <NativeText
            testID="home-today-title"
            accessibilityRole="header"
            className="font-sans text-2xl font-bold text-foreground"
          >
            {workout.title}
          </NativeText>
          {mark === undefined ? null : (
            <View
              testID={`home-today-${workout.status}`}
              className="flex-row items-center gap-1.5"
            >
              <LandingIcon
                workoutId={planned.id}
                done={workout.status === 'done'}
              >
                <Icon name={mark.icon} size={16} colorClassName={mark.color} />
              </LandingIcon>
              <NativeText
                className={`font-sans text-sm font-semibold ${mark.tone}`}
              >
                {mark.words}
              </NativeText>
            </View>
          )}
          {workout.missedNote === undefined ? null : (
            <Text variant="caption">{workout.missedNote}</Text>
          )}
        </View>
        {watch === undefined ? null : <Watch line={watch} />}
        {steps === undefined ? null : (
          <IntensityStrip workout={planned} steps={steps} />
        )}
        {/* On a Goal Event's day the reason is the event itself. */}
        {workout.isGoalEvent || why === undefined ? null : (
          <Text testID="home-today-why" variant="caption">
            {`Why: ${why}`}
          </Text>
        )}
        {workout.isGoalEvent || goal === undefined ? null : (
          <GoalEventLineView line={goal} variant="caption" from="Home" />
        )}
        {activity === undefined ? null : (
          <Button
            testID="home-today-activity"
            label="See how it went"
            onPress={() => router.push(`/activity/${activity.id}`)}
          />
        )}
        <Button
          testID="home-today-open"
          variant={activity === undefined ? 'filled' : 'outline'}
          label={workout.isGoalEvent ? 'Open goal event' : 'Open workout'}
          onPress={open}
        />
      </View>
    </Card>
  )
}
