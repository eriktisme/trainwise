import { compare } from '../domain/comparison'
import { isAnswered, type Match } from '../domain/match'
import {
  addDays,
  dayOf,
  dayWhere,
  lastDayEnded,
  pair,
} from '../domain/matching'
import { expiresOn, reasonsToAsk } from '../domain/question'
import { reasonsToReview, reviewDue } from '../domain/review'
import type { WorkoutsPlanned } from '../domain/workout'
import type {
  AthletesMatches,
  AthletesQuestions,
  MissedWorkout,
  QuestionToAsk,
  StoredActivityToMatch,
  WorkoutReviews,
} from './ports'

export interface MatchPorts {
  readonly matches: AthletesMatches
  readonly questions: AthletesQuestions
  readonly workoutsPlanned: WorkoutsPlanned
  readonly now: () => Date
  /** The Athlete's IANA zone, or null while their phone has sent none. */
  readonly timeZone: string | null
  /** False once the Athlete turned off looking at their Activities in their Coach Settings. */
  readonly asks: () => Promise<boolean>
  readonly reviews: WorkoutReviews
}

/** How far back every run looks, as the nightly catch-up of Activities does, so a late Activity still finds its Workout. */
export const MATCH_WINDOW_DAYS = 14

// A Workout moves at most to the end of its Week, so a run also reads the six days either side for one moved off a day it matches.
const MOVED_WITHIN_DAYS = 6

export interface Matched {
  /** Activities whose Match changed. */
  readonly changed: number
  readonly missed: number
  /** Activities newly asked about. */
  readonly asked: number
}

/*
 * Asks about each Activity matched to a Workout it departed from, while a
 * question about it may still wait, and withdraws an unanswered one about an
 * Activity that no longer departs, as once its intervals arrive on target.
 * An Activity is asked about once at most, so it never gets a second. With
 * looking at Activities turned off it asks nothing new, and still withdraws.
 */
const askAbout = async (
  questions: AthletesQuestions,
  next: ReadonlyMap<string, Match>,
  days: ReadonlyMap<string, string>,
  today: string,
  asks: boolean
): Promise<number> => {
  const toAsk: QuestionToAsk[] = []
  const settled: string[] = []
  for (const [activityId, match] of next) {
    const day = days.get(activityId)
    const reasons =
      match.status === 'matched' ? reasonsToAsk(match.comparison) : []
    if (reasons.length === 0 || day === undefined) settled.push(activityId)
    else if (asks && expiresOn(day) >= today)
      toAsk.push({ activityId, reasons, expiresOn: expiresOn(day) })
  }
  await questions.withdraw(settled)
  return questions.ask(toAsk)
}

/*
 * Asks for the Workout Review of each Activity matched to a Workout it
 * stands out from, unless its question still waits for the Athlete's
 * answer, which answering or the first run after it expired asks for.
 */
const reviewWhatStandsOut = async (
  { questions, reviews }: Pick<MatchPorts, 'questions' | 'reviews'>,
  next: ReadonlyMap<string, Match>,
  activities: ReadonlyMap<string, StoredActivityToMatch>,
  intended: ReadonlyMap<string, number | null>,
  today: string
): Promise<void> => {
  for (const [activityId, match] of next) {
    const activity = activities.get(activityId)
    if (
      match.status === 'matched' &&
      activity !== undefined &&
      reasonsToReview(match.comparison, {
        rated: activity.effort,
        intended: intended.get(activityId) ?? null,
      }).length > 0 &&
      reviewDue(activity.day, today, await questions.find(activityId))
    )
      await reviews.ask(activityId)
  }
}

/*
 * Matches the Athlete's Activities to their Workouts on the days an approved
 * Season Plan covers: the last MATCH_WINDOW_DAYS, and any days Activities
 * were just stored on. Each day is matched again from scratch, so running it
 * twice changes nothing, and an Activity arriving late takes its Workout
 * back from the Missed Workouts. An Activity on the day a Workout was moved
 * off, of its Sport, is that Workout when none still planned there fits
 * better, so a session done before the move synced is not planned twice.
 * An Athlete's answer is never overwritten. With looking at Activities on,
 * it asks about each Activity that departed from its Workout, and for the
 * Workout Review of each that stands out.
 */
export const matchActivities = async (
  ports: MatchPorts,
  stored?: { readonly from: string; readonly until: string }
): Promise<Matched> => {
  // Before reading, so an answer committed meanwhile is read rather than overwritten.
  await ports.matches.lock()
  const now = ports.now()
  // A day ahead of UTC, where it is already tomorrow somewhere.
  const latest = addDays(dayOf(now), 1)
  const earliest = addDays(dayOf(now), -MATCH_WINDOW_DAYS)
  const from =
    stored !== undefined && stored.from < earliest ? stored.from : earliest
  const until =
    stored !== undefined && stored.until > latest ? stored.until : latest
  const read = {
    from: addDays(from, -MOVED_WITHIN_DAYS),
    until: addDays(until, MOVED_WITHIN_DAYS),
  }
  const days = await ports.workoutsPlanned(read.from, read.until)
  if (days.length === 0) return { changed: 0, missed: 0, asked: 0 }
  const activities = await ports.matches.activitiesOn(read.from, until)
  const answered = await ports.matches.answeredWorkouts(read.from, read.until)
  const ended = lastDayEnded(now, ports.timeZone)
  const next = new Map<string, Match>()
  // How hard each matched Activity's Workout is meant to feel.
  const intended = new Map<string, number | null>()
  const missed: MissedWorkout[] = []
  // Each Workout is done at most once, by the first day, in order, that pairs it.
  const done = new Set<string>()
  const unanswered = days
    .flatMap((day) => day.workouts)
    .filter((workout) => !answered.has(workout.id))
  for (const day of days) {
    const open = activities.filter(
      (activity) => activity.day === day.date && !isAnswered(activity.match)
    )
    const free = unanswered.filter(
      (workout) =>
        !done.has(workout.id) &&
        (workout.date === day.date || workout.movedFrom === day.date)
    )
    // TrainWise never plans mobility, so it is extra without asking.
    for (const activity of open)
      if (activity.sport === 'mobility')
        next.set(activity.id, { status: 'extra' })
    const paired = pair(
      open.filter((activity) => activity.sport !== 'mobility'),
      free
    )
    for (const activity of open) {
      if (activity.sport === 'mobility') continue
      const workout = paired.get(activity.id)
      if (workout !== undefined) intended.set(activity.id, workout.effort)
      next.set(
        activity.id,
        workout === undefined
          ? { status: 'unmatched' }
          : {
              status: 'matched',
              workoutId: workout.id,
              workoutDate: workout.date,
              comparison: compare(workout, activity),
            }
      )
    }
    for (const workout of paired.values()) done.add(workout.id)
    // The days read only for Workouts moved off them are marked by the run that covers them.
    if (day.date > ended || day.date < from) continue
    for (const workout of free)
      if (
        workout.date === day.date &&
        !done.has(workout.id) &&
        // The one brought onto the day for Readiness, when the session swapped off it was done there instead.
        !free.some(
          (other) => other.swappedWith === workout.id && done.has(other.id)
        )
      )
        missed.push({
          workoutId: workout.id,
          date: workout.date,
          sport: workout.sport,
        })
  }
  const changed = await ports.matches.save(next)
  const today = dayWhere(now, ports.timeZone)
  const asks = await ports.asks()
  const asked = await askAbout(
    ports.questions,
    next,
    new Map(activities.map((activity) => [activity.id, activity.day])),
    today,
    asks
  )
  if (asks)
    await reviewWhatStandsOut(
      ports,
      next,
      new Map(activities.map((activity) => [activity.id, activity])),
      intended,
      today
    )
  if (from <= ended)
    await ports.matches.markMissed(from, until < ended ? until : ended, missed)
  return { changed, missed: missed.length, asked }
}
