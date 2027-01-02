import type { ExerciseEdit } from '@repo/contracts'
import type { LiftedSession } from '@repo/strength'
import { desc, eq } from 'drizzle-orm'
import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities, seenHints } from '@/db/schema'
import { goalEventLine } from '@/forecast/goal-event-line'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import {
  MISSED_TABLES,
  readMissed,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { canSend } from '@/plan/watch'
import { workoutTitle } from '@/plan/workout'
import { missedLines, reasonsOfWorkout } from '@/plan/workout-reasons'
import {
  findWorkout,
  stepsOf,
  watchLine,
  whyLaidOut,
  workoutEyebrow,
} from '@/plan/workout-detail'
import { MOVE_TABLES, moveFactsOf, readMoveState } from '@/plan/hand-change'
import { canChange } from '@/plan/workout-options'
import { type ExerciseChanging, WorkoutView } from '@/plan/workout-view'
import { dismissRefused } from '@/outbox/outbox'
import { endOfNextWeek } from '@/plan/days'
import { useHevy } from '@/providers/hevy'
import { useIntervals } from '@/providers/intervals'
import { editsOf } from '@/strength/changes'
import {
  EXERCISE_MARK_TABLES,
  markOf,
  type MarkState,
  readMarkState,
} from '@/strength/marks'
import { baseOfExercises } from '@/strength/overlay'
import {
  type ChangeState,
  EXERCISE_CHANGE_TABLES,
  factsOf,
  readChangeState,
} from '@/strength/rows'
import { changeNotes, undoAt } from '@/strength/sheet'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { dayOf } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { PlaceholderBlock, PlaceholderRows } from '@/ui/placeholder'
import { PlanWaiting } from '@/plan/plan-waiting'
import { EmptyState, ErrorState } from '@/ui/states'
import { DELIVERY_TABLES, readDeliveries } from '@/plan/deliveries'
import { ACTIVITY_TABLES, readDone } from '@/activities/rows'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

const readLifted = (db: Database): LiftedSession[] =>
  db
    .select({ at: activities.startedAt, exercises: activities.exercises })
    .from(activities)
    .where(eq(activities.sport, 'strength'))
    .orderBy(desc(activities.startedAt))
    .all()
    .flatMap(({ at, exercises }) =>
      exercises === null ? [] : [{ on: dayOf(at), exercises }]
    )

// The change actions of a strength Workout, with what changed on each exercise and an undo for it.
const readLikeAsked = (db: Database) =>
  new Set(
    db
      .select({ hint: seenHints.hint })
      .from(seenHints)
      .all()
      .map(({ hint }) => hint)
  )

const LIKE_ASKED_TABLES = [seenHints]

// The last exercise swapped in that the Athlete has not marked, nor said is just for this Workout, to ask whether they like it.
const likeSwapOf = (
  db: Database,
  state: ChangeState,
  marks: MarkState,
  asked: ReadonlySet<string>,
  workoutId: string,
  edits: readonly ExerciseEdit[]
): ExerciseChanging['likeSwap'] => {
  const hint = (id: string) => `like-swap:${workoutId}:${id}`
  const swappedIn = edits
    .flatMap(({ to }) => (to === null ? [] : [to]))
    .filter((id) => markOf(marks, id) === undefined && !asked.has(hint(id)))
    .at(-1)
  const listed = state.list?.exercises.find(({ id }) => id === swappedIn)
  if (listed === undefined) return undefined
  return {
    title: listed.title,
    onLike: () =>
      startChange(db, (write) =>
        write({
          name: 'markExercise',
          payload: { hevyTemplateId: listed.id, mark: 'like' },
        })
      ),
    onJustToday: () => {
      db.insert(seenHints)
        .values({ hint: hint(listed.id) })
        .onConflictDoNothing()
        .run()
    },
  }
}

const exerciseChangingOf = (
  db: Database,
  state: ChangeState,
  workoutId: string,
  marks: MarkState,
  asked: ReadonlySet<string>
): ExerciseChanging | undefined => {
  const facts = factsOf(state, workoutId)
  if (facts === undefined) return undefined
  const change = state.changes.find((each) => each.workoutId === workoutId)
  const edits = editsOf(
    facts.planned,
    change !== undefined && change.base === baseOfExercises(facts.planned)
      ? change
      : undefined
  )
  const refused = state.refused.find((each) => each.workoutId === workoutId)
  const likeSwap = likeSwapOf(db, state, marks, asked, workoutId, edits)
  return {
    ...(likeSwap === undefined ? {} : { likeSwap }),
    notes: changeNotes(facts.planned, edits),
    onOpen: (at) => router.push(`/exercise/${workoutId}/${at}`),
    onUndo: (at) =>
      startChange(db, (write) =>
        write({
          name: 'changeWorkoutExercises',
          payload: { workoutId, exercises: undoAt(facts.planned, edits, at) },
        })
      ),
    onReorder: () =>
      startChange(db, () => router.push(`/reorder/${workoutId}`)),
    ...(refused === undefined
      ? {}
      : {
          undone: {
            message:
              refused.message ??
              'TrainWise could not accept your change, so it was undone.',
            onDismiss: () => dismissRefused(db, refused.id),
          },
        }),
  }
}

/** One Workout of the Season Plan, opened from its day on the Week, read from the phone so it opens offline. */
export default function WorkoutScreen() {
  const {
    id,
    version,
    from: opener,
  } = useLocalSearchParams<{
    id: string
    version?: string
    /** The screen it was opened from, such as Home, for the link back; `widget` from the Today widget, which opens it over Home. */
    from?: string
  }>()
  const back = opener === 'widget' ? 'Home' : (opener ?? 'Week')
  const db = useDatabase()
  const today = useToday()
  const { current, draft } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const deliveries = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const done = useLiveQuery(readDone, ACTIVITY_TABLES)
  const lifted = useLiveQuery(readLifted, ACTIVITY_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const moveState = useLiveQuery(readMoveState, MOVE_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const { state: intervals } = useIntervals()
  const { state: hevy } = useHevy()
  const changeState = useLiveQuery(readChangeState, EXERCISE_CHANGE_TABLES)
  const marks = useLiveQuery(readMarkState, EXERCISE_MARK_TABLES)
  const likeAsked = useLiveQuery(readLikeAsked, LIKE_ASKED_TABLES)

  // The same Workout can sit in the current plan and the Draft, so the Version it was opened from goes first.
  const versions = [current, draft].filter((each) => each !== undefined)
  versions.sort((a, b) => Number(b.id === version) - Number(a.id === version))
  const found = versions
    .map((each) => {
      const inVersion = findWorkout(each, id)
      return inVersion === undefined
        ? undefined
        : { ...inVersion, version: each }
    })
    .find((each) => each !== undefined)

  if (found === undefined) {
    const retry = () => void updateNow(db)
    const state = screenState(versions.length > 0, update)
    return (
      <Screen title="Workout" back={back}>
        <PlanWaiting
          waiting={state === 'loading'}
          shape={
            <View className="gap-4">
              <PlaceholderBlock className="h-7 w-52" />
              <PlaceholderBlock className="h-4 w-40" />
              <PlaceholderBlock className="h-24 w-full" />
              <PlaceholderRows rows={3} />
            </View>
          }
        >
          {state === 'offline' ? (
            <ErrorState
              title="No signal yet"
              message="TrainWise needs signal once to bring in your season plan. After that it stays on this phone."
              onRetry={retry}
            />
          ) : state === 'failed' ? (
            <UpdateFailed
              title="Your season plan did not come in"
              onRetry={retry}
            />
          ) : (
            <EmptyState
              title="This workout is no longer in your plan"
              message="Your season plan changed since this workout was planned. The Week on the Plan tab shows what is planned now."
            />
          )}
        </PlanWaiting>
      </Screen>
    )
  }

  const { workout, week, version: from } = found
  const doneIds = new Set(done.flatMap(({ workoutId }) => workoutId ?? []))
  // Only the approved plan changes by hand; the sheet says when moving waits for an Update.
  const changeable =
    from === current &&
    workout.kind !== 'goal-event' &&
    workout.date <= endOfNextWeek(today) &&
    canChange(workout, {
      withOptions: new Set(workout.id === undefined ? [] : [workout.id]),
      today,
      done: doneIds,
      week: week.workouts,
    })
  const moving =
    from === current && workout.id !== undefined
      ? moveFactsOf(moveState, workout.id, today, doneIds)
      : undefined
  // Only with Hevy, which offline the Exercise List it brought stands in for.
  const hevyOn =
    hevy.status === 'connected' ||
    ((hevy.status === 'unknown' || hevy.status === 'checking') &&
      changeState.list !== undefined)
  const changing =
    from === current &&
    hevyOn &&
    workout.id !== undefined &&
    workout.date <= endOfNextWeek(today) &&
    canChange(workout, {
      withOptions: new Set([workout.id]),
      today,
      done: doneIds,
      week: week.workouts,
    })
      ? exerciseChangingOf(db, changeState, workout.id, marks, likeAsked)
      : undefined
  // Done wins, as on the Week: an Activity arriving late takes it back from missed.
  const missedReasons =
    workout.id !== undefined && from === current && !doneIds.has(workout.id)
      ? missed.get(workout.id)
      : undefined
  return (
    <Screen
      title={workoutTitle(workout, undefined)}
      eyebrow={workoutEyebrow(workout, today)}
      back={back}
      footer={
        changeable ? (
          <Button
            testID="move-or-change"
            variant="outline"
            label="Move or change"
            onPress={() =>
              startChange(db, () =>
                router.push({
                  pathname: '/move-workout/[id]',
                  params: { id: workout.id ?? '', from: 'Workout' },
                })
              )
            }
          />
        ) : undefined
      }
    >
      <WorkoutView
        workout={workout}
        steps={stepsOf(workout, from)}
        why={whyLaidOut(workout, week, from.reasons, {
          goalEvents: events,
          timeOff,
          today,
        })}
        // The Forecast speaks of the approved plan's Phase, never a Draft's.
        goal={
          from === current
            ? goalEventLine(
                {
                  date: workout.date,
                  reasons: reasonsOfWorkout(workout, from.reasons ?? []),
                },
                { goalEvents: events, forecasts, phases: from.phases, today }
              )
            : undefined
        }
        changing={changing}
        lifted={lifted}
        missed={
          missedReasons === undefined
            ? undefined
            : missedLines(missedReasons, workout.sport)
        }
        // Only an approved plan goes to the watch.
        watch={
          from === current
            ? watchLine(
                workout,
                deliveries.find((each) => each.workoutId === workout.id),
                {
                  today,
                  done: doneIds,
                  connected: canSend(intervals.status),
                },
                moving?.pending === true ? moving.back?.day : undefined
              )
            : undefined
        }
      />
      {/* Pain can stop today's and later Workouts, never one already past. */}
      {from === current && workout.date >= today ? (
        <Button
          testID="something-hurts"
          variant="outline"
          label="Something hurts"
          onPress={() =>
            router.push({
              pathname: '/pain',
              params: { from: workoutTitle(workout, undefined) },
            })
          }
        />
      ) : null}
    </Screen>
  )
}
