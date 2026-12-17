import { router } from 'expo-router'
import type { ReactNode } from 'react'
import Animated from 'react-native-reanimated'
import { Pressable, Text as NativeText, View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import {
  goalEvents,
  type PhoneMatch,
  updateState,
  workoutDeliveries,
} from '@/db/schema'
import { formatDay, formatLongDay } from '@/format/format'
import { type GoalEventLine, goalEventLine } from '@/forecast/goal-event-line'
import { GoalEventLineView } from '@/forecast/goal-event-line-view'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { type Sport, SPORT_FILLS } from '@/ui/sport'
import { readGoalEvents } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'
import type { SeasonWeek } from '@/plan/week'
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
  steadyLine,
  stepsOf,
  type WatchLine,
  watchLine,
  whyInBrief,
  whyThisWorkout,
} from '@/plan/workout-detail'
import { canSend } from '@/plan/watch'
import { EffortForm } from '@/activities/effort-form'
import { reasonsOfWorkout, TIME_OFF_WHY } from '@/plan/workout-reasons'
import { IntensityStrip, Watch } from '@/plan/workout-view'
import { useIntervals } from '@/providers/intervals'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { TYPE_NAMES } from '@/time-off/rules'
import { updateNow } from '@/update/background'
import { useLanded } from '@/update/landed'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Card, InCard } from '@/ui/card'
import { Icon } from '@/ui/icon'
import { settleIn, useReduceMotion } from '@/ui/motion'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

import {
  homePlanOf,
  nextDaysOf,
  type TodayWorkout,
  todayOf,
  todayPlannedOf,
  tomorrowOf,
  weekGlance,
} from './today'
import { workoutResult } from './today-result'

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
  readonly match: PhoneMatch | null
}

/** An Activity as Home's result row needs it, which also says how it went. */
export interface Finished extends Trained {
  readonly trainingLoad: number | null
  /** How hard the Athlete said it felt, 1 to 10. */
  readonly effort: number | null
}

const toPlan = () => router.navigate('/plan')

/** What Home shows of the Season Plan: today, the coming days and this Week, read once for all three. */
export const useHomePlan = (today: string, trained: readonly Trained[]) => {
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const drafting = useLiveQuery(isDrafting, DRAFTING_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const home = homePlanOf(plans, drafting)
  if (home.kind !== 'plan')
    return {
      home,
      day: undefined,
      tomorrow: undefined,
      next: [],
      glance: undefined,
    }
  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  const facts = events.map(({ id, name, priority }) => ({ id, name, priority }))
  const track = { done, missed }
  const day = todayOf(home.current, facts, today, track)
  return {
    home,
    day,
    tomorrow: tomorrowOf(home.current, facts, day, today, track),
    next: nextDaysOf(home.current, facts, day, today, timeOff),
    glance: weekGlance(home.current, today, trained, timeOff),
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
  plan: { home, day, tomorrow },
  today,
  trained,
}: {
  readonly plan: HomePlanView
  readonly today: string
  readonly trained: readonly Finished[]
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
  const cardOf = (
    workout: TodayWorkout,
    week: SeasonWeek,
    of: string | undefined,
    when: 'Today' | 'Tomorrow'
  ) => (
    <WorkoutCard
      key={workout.key}
      when={when}
      workout={workout}
      version={home.current}
      why={whyInBrief(
        whyThisWorkout(workout.planned, week, home.current.reasons, {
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
      of={of}
      watch={watchLine(
        workout.planned,
        deliveries.find(({ workoutId }) => workoutId === workout.planned.id),
        {
          today,
          done,
          connected: canSend(intervals.status),
        }
      )}
    />
  )
  return (
    <View className="gap-3">
      {day.kind === 'training' ? (
        day.workouts.map((workout, at) => {
          const of =
            day.workouts.length > 1
              ? `${at + 1} of ${day.workouts.length}`
              : undefined
          const activity =
            workout.status === 'done'
              ? trained.find(
                  ({ workoutId }) =>
                    workoutId !== null && workoutId === workout.planned.id
                )
              : undefined
          return activity === undefined ? (
            cardOf(workout, day.week, of, 'Today')
          ) : (
            <ResultRow
              key={workout.key}
              workout={workout}
              of={of}
              activity={activity}
            />
          )
        })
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
      {tomorrow === undefined ? null : tomorrow.kind === 'training' ? (
        tomorrow.workouts.map((workout, at) =>
          cardOf(
            workout,
            tomorrow.week,
            tomorrow.workouts.length > 1
              ? `${at + 1} of ${tomorrow.workouts.length}`
              : undefined,
            'Tomorrow'
          )
        )
      ) : (
        <Quiet
          testID="home-tomorrow-rest"
          eyebrow="Tomorrow"
          title="Rest day"
          message={
            tomorrow.next === undefined
              ? 'Rest is when your body absorbs the training.'
              : `Next: ${formatDay(dateOf(tomorrow.next.day), dateOf(today))}, ${tomorrow.next.title}.`
          }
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

/**
 * One of the day's Workouts, which opens with a tap anywhere on it: the
 * Workout, or on a Goal Event's day the Goal Event's forecast.
 */
function WorkoutCard({
  when,
  workout,
  version,
  why,
  goal,
  of,
  watch,
}: {
  readonly when: 'Today' | 'Tomorrow'
  readonly workout: TodayWorkout
  /** The Season Plan it is in, which holds its steps. */
  readonly version: SharedSteps
  /** Why it is planned, or undefined when nothing can be said. */
  readonly why: string | undefined
  /** Which Goal Event it is for and how the current Phase moved its range, when there is one to say. */
  readonly goal: GoalEventLine | undefined
  /** "1 of 2" on a double day. */
  readonly of: string | undefined
  /** Whether it is on the watch, or undefined once it is done or never goes there. */
  readonly watch: WatchLine | undefined
}) {
  const id = when === 'Today' ? 'home-today' : 'home-tomorrow'
  const eyebrow = [when === 'Tomorrow' ? when : undefined, of, workout.detail]
    .filter((part) => part !== undefined)
    .join(' · ')
  const { planned, opens } = workout
  const steps = stepsOf(planned, version)
  const steady =
    steps === undefined ? undefined : steadyLine(planned.sport, steps)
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
  const mark = workout.status === 'missed' ? MARKS.missed : undefined
  const spoken = [
    spokenDetail(eyebrow),
    workout.title,
    mark?.words,
    workout.missedNote,
    watch?.text,
    steady,
    workout.isGoalEvent || why === undefined ? undefined : `Why: ${why}`,
  ]
    .filter((part) => part !== undefined)
    .join('. ')
  return (
    <InCard value>
      <View testID={id} className="rounded-2xl border border-border">
        <Pressable
          testID={`${id}-open`}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          accessibilityHint={
            workout.isGoalEvent ? 'Opens the goal event' : 'Opens the workout'
          }
          onPress={open}
          className="gap-3 p-4 active:opacity-70"
        >
          <View className="flex-row items-start gap-3">
            <View className="flex-1 gap-1">
              <Text testID={`${id}-detail`} variant="caption">
                {eyebrow}
              </Text>
              <NativeText
                testID={`${id}-title`}
                className="font-sans text-2xl font-bold text-foreground"
              >
                {workout.title}
              </NativeText>
              {mark === undefined ? null : (
                <View
                  testID={`${id}-missed`}
                  className="flex-row items-center gap-1.5"
                >
                  <Icon
                    name={mark.icon}
                    size={16}
                    colorClassName={mark.color}
                  />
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
            <Icon name="forward" size={20} colorClassName="accent-muted" />
          </View>
          {watch === undefined ? null : <Watch line={watch} />}
          {steady !== undefined ? (
            <View testID="workout-steady" className="gap-2">
              <Text className="font-semibold">{steady}</Text>
              <View
                className={`h-2 rounded-full ${SPORT_FILLS[planned.sport]}`}
              />
            </View>
          ) : steps === undefined ? null : (
            <IntensityStrip workout={planned} steps={steps} />
          )}
          {/* On a Goal Event's day the reason is the event itself. */}
          {workout.isGoalEvent || why === undefined ? null : (
            <Text testID={`${id}-why`} variant="caption">
              {`Why: ${why}`}
            </Text>
          )}
        </Pressable>
        {/* Outside the card's tap, so VoiceOver reaches its own link to the forecast. */}
        {workout.isGoalEvent || goal === undefined ? null : (
          <View className="px-4 pb-4">
            <GoalEventLineView line={goal} variant="caption" from="Home" />
          </View>
        )}
      </View>
    </InCard>
  )
}

/**
 * A Workout once it is done: how it went against the plan, which opens its
 * Activity, and how hard it felt, asked in one tap until the Athlete says.
 */
function ResultRow({
  workout,
  of,
  activity,
}: {
  readonly workout: TodayWorkout
  /** "1 of 2" on a double day. */
  readonly of: string | undefined
  readonly activity: Finished
}) {
  const result = workoutResult(activity)
  const positive = result.tone === 'positive'
  const title = of === undefined ? workout.title : `${of} · ${workout.title}`
  return (
    <View
      testID="home-today"
      className={`gap-3 rounded-2xl p-4 ${positive ? 'bg-positive-soft' : 'bg-caution-soft'}`}
    >
      <Pressable
        testID="home-today-activity"
        accessibilityRole="button"
        accessibilityLabel={[title, result.status, result.facts].join('. ')}
        accessibilityHint="Opens how it went"
        onPress={() => router.push(`/activity/${activity.id}`)}
        className="min-h-11 flex-row items-center gap-3 active:opacity-70"
      >
        <LandingIcon workoutId={workout.planned.id} done>
          <Icon
            name={positive ? 'check' : 'caution'}
            size={20}
            colorClassName={positive ? 'accent-positive' : 'accent-caution'}
          />
        </LandingIcon>
        <View className="flex-1 gap-0.5">
          <Text testID="home-today-title" className="font-semibold">
            {title}
          </Text>
          <NativeText
            testID={`home-today-${positive ? 'done' : 'partly'}`}
            className={`font-sans text-sm font-semibold ${positive ? 'text-positive' : 'text-caution'}`}
          >
            {result.status}
          </NativeText>
          <Text testID="home-today-facts" variant="caption" tone="foreground">
            {result.facts}
          </Text>
        </View>
        <Icon name="forward" size={20} colorClassName="accent-muted" />
      </Pressable>
      {result.pending ? (
        <Text variant="caption">
          How it compared with the plan arrives with the next update.
        </Text>
      ) : null}
      {activity.effort === null ? (
        <View className="border-t border-border pt-3">
          <EffortForm activityId={activity.id} effort={activity.effort} />
        </View>
      ) : null}
    </View>
  )
}
