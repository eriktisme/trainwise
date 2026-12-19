import type { CoachCard } from '@repo/contracts'

import * as schema from '@/db/schema'
import { dayOf } from '@/plan/days'
import { readSeasonPlans } from '@/plan/rows'
import { seasonPlace, seasonSpanOf } from '@/plan/week'
import { workoutTitle } from '@/plan/workout'
import { readReadiness } from '@/readiness/rows'
import type { PhoneDatabase } from '@/update/update'

import type { PhoneNow } from './view'

export const CARD_NOW_TABLES = [
  schema.activities,
  schema.seasonPlanVersions,
  schema.readiness,
  schema.forecasts,
]

/** What the phone holds that a card drew from, read once for every card on the screen. */
export const readCardNow = (db: PhoneDatabase) => {
  const { current } = readSeasonPlans(db)
  return {
  season: current === undefined ? undefined : seasonSpanOf(current),
  activities: db
    .select({
      id: schema.activities.id,
      startedAt: schema.activities.startedAt,
      effort: schema.activities.effort,
      match: schema.activities.match,
    })
    .from(schema.activities)
    .all(),
  workouts: (current?.phases ?? []).flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  ),
  readiness: readReadiness(db),
  forecasts: db
    .select({
      goalEventId: schema.forecasts.goalEventId,
      day: schema.forecasts.day,
    })
    .from(schema.forecasts)
    .all(),
  }
}

type CardNow = ReturnType<typeof readCardNow>

/** The phone's side of a card, for `changedSince`. */
export const nowOf = (card: CoachCard, phone: CardNow): PhoneNow => {
  if (card.kind === 'week')
    return {
      kind: 'week',
      activityIds: phone.activities
        .filter(({ startedAt, match }) => {
          const day = dayOf(startedAt)
          // The same Activities the week tool counts, so one before the plan began never reads as new.
          return (
            card.startsOn <= day &&
            day <= card.endsOn &&
            phone.season !== undefined &&
            seasonPlace(phone.season, day) === 'during' &&
            match?.status !== 'not-training'
          )
        })
        .map(({ id }) => id),
      workouts: phone.workouts.flatMap(({ id, date, minutes }) =>
        id !== undefined && card.startsOn <= date && date <= card.endsOn
          ? [{ id, minutes }]
          : []
      ),
    }
  if (card.kind === 'workout') {
    const activity = phone.activities.find(({ id }) => id === card.activityId)
    const match =
      activity?.match !== null &&
      activity?.match !== undefined &&
      'workoutId' in activity.match &&
      activity.match.workoutId === card.workoutId
        ? activity.match
        : undefined
    return {
      kind: 'workout',
      found: match !== undefined,
      completion: match?.comparison?.completion ?? null,
      effort: activity?.effort ?? null,
    }
  }
  if (card.kind === 'readiness')
    return {
      kind: 'readiness',
      judgement:
        phone.readiness?.day === card.day
          ? phone.readiness.judgement
          : undefined,
    }
  return {
    kind: 'forecast',
    workedOutOn: phone.forecasts.find(
      ({ goalEventId }) => goalEventId === card.goalEventId
    )?.day,
  }
}

/** A Workout card's name, from the plan on the phone, or undefined once the plan no longer holds it. */
export const workoutTitleOf = (
  card: CoachCard,
  phone: CardNow
): string | undefined => {
  if (card.kind !== 'workout') return undefined
  const workout = phone.workouts.find(({ id }) => id === card.workoutId)
  return workout === undefined ? undefined : workoutTitle(workout, undefined)
}
