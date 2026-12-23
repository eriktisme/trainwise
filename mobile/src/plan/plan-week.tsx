import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'

import { useAvailability } from '@/availability/availability-form'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { useIntervals } from '@/providers/intervals'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { EmptyState } from '@/ui/states'
import { DELIVERY_TABLES, readDeliveries } from '@/plan/deliveries'
import { ACTIVITY_TABLES } from '@/activities/rows'
import { readWeeklyReview, WEEKLY_REVIEW_TABLES } from '@/weekly-review/rows'
import { reviewedDays } from '@/weekly-review/view'

import { MISSED_TABLES, type PlanRow, readMissed } from './rows'
import { doneSeconds, seasonSpanOf, weekOfToday, weeksOf } from './week'
import { canSend, watchRows, watchSummary } from './watch'
import { WeekView } from './week-view'
import { weekReasonLines, whyNothingPlanned } from './workout-reasons'

export const readActivities = (db: Database) =>
  db
    .select({
      id: activities.id,
      sport: activities.sport,
      name: activities.name,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      workoutId: activities.workoutId,
      match: activities.match,
    })
    .from(activities)
    .all()
// The Workouts an Activity on the phone counts as.
export const doneOf = (
  trained: readonly { readonly workoutId: string | null }[]
) => new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))

const choose = <T,>(_: T, next: T): T => next

/** One Week of a plan, stepping to the Weeks around it; it opens on `monday`'s Week, or on the Week today is in. */
export function PlanWeek({
  plan,
  isCurrent,
  monday: asked,
  today,
  from,
}: {
  readonly plan: PlanRow
  /** Whether it is the approved plan, which alone goes to the watch. */
  readonly isCurrent: boolean
  readonly monday: string | null
  readonly today: string
  /** The title of the screen it is on, for the link back from what it opens. */
  readonly from: 'Plan' | 'Week'
}) {
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const trained = useLiveQuery(readActivities, ACTIVITY_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const deliveries = useLiveQuery(readDeliveries, DELIVERY_TABLES)
  const review = useLiveQuery(readWeeklyReview, WEEKLY_REVIEW_TABLES)
  const { state: intervals } = useIntervals()
  const availability = useAvailability()
  // The Monday of the Week shown, or null for the Week today is in.
  const [monday, showWeek] = useActionState(choose<string | null>, asked)

  const facts = events.map(({ id, name, priority }) => ({ id, name, priority }))
  const weeks = weeksOf(plan.phases, plan.exerciseLists)
  const season = seasonSpanOf(plan)
  const now = weekOfToday(weeks, today)
  const found =
    monday === null ? -1 : weeks.findIndex((week) => week.startsOn === monday)
  const at = found === -1 ? now : found
  const week = weeks[at]
  if (week === undefined)
    return (
      <EmptyState
        title="No weeks in this plan"
        message="This plan has no training to show yet."
      />
    )
  const done = doneOf(trained)
  const why = whyNothingPlanned(week, season, plan.reasons ?? [], timeOff)
  return (
    <WeekView
      versionId={plan.id}
      movable={isCurrent}
      why={why}
      // The reason that says why the Week is empty shows once, as its why.
      notes={weekReasonLines(week, plan.reasons ?? []).filter(
        (line) => line !== why
      )}
      week={week}
      isFirst={at === 0}
      isLast={at === weeks.length - 1}
      isThisWeek={at === now}
      season={season}
      onStep={(step) =>
        startTransition(() =>
          showWeek(
            step === 'today'
              ? null
              : (weeks[at + (step === 'next' ? 1 : -1)]?.startsOn ??
                  week.startsOn)
          )
        )
      }
      goalEvents={facts}
      done={doneSeconds(trained, week, season)}
      track={{ done, missed, activities: trained }}
      review={
        isCurrent ? reviewedDays(review, week.startsOn, today) : undefined
      }
      onOpenReview={() => router.push(`/weekly-review?from=${from}`)}
      watch={
        isCurrent
          ? watchSummary(
              watchRows(plan.phases, deliveries, facts, {
                today,
                done,
                connected: canSend(intervals.status),
              })
            )
          : undefined
      }
      availability={availability}
      today={today}
    />
  )
}
