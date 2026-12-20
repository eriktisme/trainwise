import type { PlannedWorkout } from '@repo/contracts'
import { eq } from 'drizzle-orm'
import { useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { AnswerForm } from '@/activities/answer-form'
import { isAnswerable } from '@/activities/answer'
import { plannedLine } from '@/activities/compare'
import {
  activityEffect,
  activityEyebrow,
  activityFacts,
  activitySource,
} from '@/activities/detail'
import { EffortForm } from '@/activities/effort-form'
import { QuestionOnActivity } from '@/activities/question-card'
import { WhatYouLifted } from '@/activities/lifted-view'
import { ComparisonHeadline, StepByStep } from '@/activities/planned-vs-done'
import {
  answeredAs,
  replaceableWorkout,
  unmatchedQuestion,
  workoutOnDay,
} from '@/activities/unmatched'
import { LOADS_PENDING } from '@/condition/training'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, goalEvents, updateState } from '@/db/schema'
import { useFlag } from '@/flags/use-flag'
import { formatWeekday } from '@/format/format'
import { useToday } from '@/format/today'
import { readGoalEvents } from '@/goal-events/rows'
import { dateOf, dayOf } from '@/plan/days'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { hideableEfforts, newBestsOf } from '@/progress/bests'
import { BESTS_TABLES, readBestsActivities } from '@/progress/bests-rows'
import { NewBestCard } from '@/progress/bests-view'
import { HideFromBests } from '@/progress/hide-bests'
import { workoutTitle } from '@/plan/workout'
import { updateNow } from '@/update/background'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { Stat, StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'
import { ActivityReviewRow } from '@/workout-reviews/workout-reviews'

const TABLES = [activities]
const UPDATE_TABLES = [updateState]
const GOAL_EVENT_TABLES = [goalEvents]

const readUpdate = (db: Database) => db.select().from(updateState).get()

const readActivity = (db: Database, id: string) =>
  db.select().from(activities).where(eq(activities.id, id)).get()

// Which Workout each Activity counts as, so an answer never names one already taken.
const readCounted = (db: Database) =>
  db
    .select({ id: activities.id, workoutId: activities.workoutId })
    .from(activities)
    .all()

// One reader for each id, made once outside render, as useLiveQuery asks.
const readers = new Map<
  string,
  (db: Database) => ReturnType<typeof readActivity>
>()
const readerOf = (id: string) => {
  const known = readers.get(id)
  if (known !== undefined) return known
  const read = (db: Database) => readActivity(db, id)
  readers.set(id, read)
  return read
}

const choose = <T,>(_: T, next: T): T => next

/**
 * One Activity: what the device measured, how it compared with the Workout
 * it carried out, or, when it matched nothing, what it was.
 */
export default function ActivityScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>()
  const activity = useLiveQuery(readerOf(id), TABLES)
  const counted = useLiveQuery(readCounted, TABLES)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const today = useToday()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const measured = useLiveQuery(readBestsActivities, BESTS_TABLES)
  const bestsShown = useFlag('progress-bests')
  const [changing, change] = useActionState(choose<boolean>, false)
  const db = useDatabase()
  // The Match arrives with a later Update than the Activity, so a pull fetches it without leaving.
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)
  const pull = { onRefresh: () => startTransition(refresh), refreshing }
  const back = from ?? 'Home'

  if (activity === undefined) {
    const state = screenState(false, update)
    return (
      <Screen title="Activity" back={back} refresh={pull}>
        <NotYet
          state={state === 'ready' ? 'empty' : state}
          empty={{
            title: 'This Activity is not on this phone',
            message:
              'It may have been removed in Intervals.icu. Your other Activities are on Home.',
          }}
        />
      </Screen>
    )
  }

  const workouts: readonly PlannedWorkout[] = (current?.phases ?? []).flatMap(
    (phase) => phase.weeks.flatMap((week) => week.workouts)
  )
  const names = new Map(events.map((event) => [event.id, event.name]))
  const { match } = activity
  const workout =
    match !== null && 'workoutId' in match
      ? workouts.find((each) => each.id === match.workoutId)
      : undefined
  const workoutName =
    workout === undefined
      ? undefined
      : workoutTitle(
          workout,
          workout.goalEventId === null
            ? undefined
            : names.get(workout.goalEventId)
        )
  const workoutWeekday =
    workout === undefined ? undefined : formatWeekday(dateOf(workout.date))
  const comparison =
    match !== null && 'comparison' in match ? match.comparison : null

  const day = dayOf(activity.startedAt)
  const taken = new Set(
    counted.flatMap((each) =>
      each.id === activity.id || each.workoutId === null ? [] : [each.workoutId]
    )
  )
  const nearest = replaceableWorkout(
    { sport: activity.sport, day },
    workouts,
    taken
  )
  const replaceable =
    nearest === undefined
      ? undefined
      : { workout: nearest, weekday: formatWeekday(dateOf(nearest.date)) }
  const sameDay = replaceable?.workout.date === day ? replaceable : undefined

  const asking = match?.status === 'unmatched' || changing
  const answered =
    match === null || asking
      ? undefined
      : answeredAs(
          match,
          workout === undefined || workoutWeekday === undefined
            ? undefined
            : workoutOnDay(
                {
                  id: workout.id ?? '',
                  date: workout.date,
                  title: workoutName ?? '',
                  minutes: workout.minutes,
                },
                workoutWeekday
              )
        )

  const facts = activityFacts(activity).map((fact) => ({
    ...fact,
    detail:
      comparison === null
        ? undefined
        : fact.label === 'Time'
          ? plannedLine(comparison.time, 'time')
          : fact.label === 'Load'
            ? plannedLine(comparison.trainingLoad, 'load')
            : undefined,
  }))
  const effect = activityEffect(activity)
  const counts =
    workoutWeekday === undefined
      ? undefined
      : match?.status === 'matched'
        ? `matched to ${workoutWeekday}'s workout`
        : match?.status === 'replaced'
          ? `done in place of ${workoutWeekday}'s workout`
          : undefined

  return (
    <Screen
      title={
        comparison === null ? activity.name : (workoutName ?? activity.name)
      }
      eyebrow={activityEyebrow(activity, today)}
      back={back}
      refresh={pull}
    >
      {comparison === null ? null : (
        <ComparisonHeadline comparison={comparison} sport={activity.sport} />
      )}
      {asking ? null : <QuestionOnActivity activity={activity} today={today} />}
      {asking || !bestsShown ? null : (
        <NewBestCard
          bests={newBestsOf(measured, activity.id, today)}
          now={today}
        />
      )}
      {match?.status === 'replaced' && comparison === null && !asking ? (
        <Text testID="comparison-pending" variant="caption">
          How it compared with the workout arrives with the next update.
        </Text>
      ) : null}

      {asking ? (
        <>
          <Text testID="activity-facts">
            {facts
              .map((fact) =>
                fact.label === 'Load' ? `load ${fact.value}` : fact.value
              )
              .join(' · ')}
          </Text>
          <AnswerForm
            activityId={activity.id}
            sport={activity.sport}
            question={unmatchedQuestion(activity, sameDay)}
            replaceable={replaceable}
            answered={
              match === null ||
              match.status === 'matched' ||
              match.status === 'unmatched'
                ? undefined
                : match.status
            }
            onDone={() => startTransition(() => change(false))}
          />
        </>
      ) : (
        <View testID="activity-facts">
          <StatGrid columns={2}>
            {facts.map((fact) => (
              <Stat
                key={fact.label}
                label={fact.label}
                value={fact.value}
                detail={fact.detail}
              />
            ))}
          </StatGrid>
        </View>
      )}

      {asking ? null : <WhatYouLifted activity={activity} />}

      {comparison === null || asking ? null : (
        <StepByStep comparison={comparison} sport={activity.sport} />
      )}

      {asking ? null : <ActivityReviewRow activity={activity} />}

      {answered === undefined || !isAnswerable(match) ? null : (
        <View
          testID="activity-answer"
          className="items-start rounded-2xl bg-surface px-4 pt-4 pb-1"
        >
          <Text>{answered}</Text>
          <Button
            testID="change-answer"
            variant="plain"
            label="Change your answer"
            onPress={() => startTransition(() => change(true))}
          />
        </View>
      )}

      {asking ? null : (
        <EffortForm activityId={activity.id} effort={activity.effort} />
      )}

      {asking ? null : activity.trainingLoad === null ? (
        <View className="gap-1.5">
          <Text variant="heading">What it means</Text>
          <Text testID="loads-pending" variant="caption">
            {LOADS_PENDING}
          </Text>
        </View>
      ) : effect === undefined ? null : (
        <View className="gap-1.5">
          <Text variant="heading">What it means</Text>
          <Text accessibilityLabel={effect.spoken}>{effect.shown}</Text>
          <Text variant="caption">
            What this Activity's Training Load added to your Fitness and Fatigue
            on the day.
          </Text>
        </View>
      )}

      {/* Opened from Bests they show whatever the flag says, and one hidden can always be shown again. */}
      {asking ||
      !(
        bestsShown ||
        from === 'Bests' ||
        activity.bestsHidden ||
        activity.hiddenEfforts.length > 0
      ) ? null : (
        <HideFromBests
          activity={activity}
          efforts={hideableEfforts(measured, activity.id, today)}
        />
      )}

      {asking ? null : (
        <Text variant="caption">
          {[
            comparison === null ? undefined : activity.name,
            activitySource(activity),
            counts,
          ]
            .filter((part) => part !== undefined)
            .join(' · ')}
        </Text>
      )}
    </Screen>
  )
}
