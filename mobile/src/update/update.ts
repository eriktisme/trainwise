import type {
  Activity,
  Availability,
  ChosenSports,
  CoachSettings,
  ImportProgress,
  Interruption,
  PainReport,
  MissedWorkout,
  WorkoutOptions,
  Thresholds,
  WorkoutDelivery,
  UpdatePage,
  ExerciseChange,
  ExerciseList,
  ExerciseMark,
} from '@repo/contracts'
import { EXERCISE_LIST_PARAMETER } from '@repo/contracts'
import { and, asc, eq, inArray } from 'drizzle-orm'
import type { SQLiteAsyncDatabase } from 'drizzle-orm/sqlite-core'

import type { ApiResult } from '@/api/client'
import { storeCoachTurns } from '@/coach/rows'
import { replaceConsents } from '@/consents/rows'
import { reportError } from '@/crash-reports/report'
import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { replaceGoalEvents } from '@/goal-events/rows'
import { replaceProposals } from '@/plan/proposals'
import { replaceThresholdHistory } from '@/thresholds/history'
import { replaceThresholdProposals } from '@/thresholds/proposals'
import { replaceForecasts } from '@/forecast/rows'
import { replaceConversations } from '@/coach/conversations'
import { replaceInsights } from '@/insights/rows'
import { replaceRaces } from '@/race-recap/rows'
import { replaceRaceWeeks } from '@/race-week/rows'
import { replaceCheckIn } from '@/readiness/check-in'
import { replaceReadiness } from '@/readiness/rows'
import { dayOf } from '@/time-off/rules'
import { heldSeasonPlansOf, replaceSeasonPlans } from '@/plan/rows'
import { replaceNotPlanned } from '@/plan/not-planned'
import { replaceWeeklyReview } from '@/weekly-review/rows'
import { replaceEntitlement } from '@/subscription/entitlement'
import { replaceWorkoutReviews } from '@/workout-reviews/rows'
import { COMMAND_APPLIES } from '@/outbox/commands'
import { type AnyApplies, hasPending, rebuild } from '@/outbox/replay'

export type PhoneDatabase = SQLiteAsyncDatabase<'sync', unknown>

type Failure = Extract<ApiResult<unknown>, { ok: false }>

export type UpdateOutcome = { readonly ok: true } | Failure

const UPDATE_STATE_ID = 1

const toRow = (activity: Activity): typeof schema.activities.$inferInsert => ({
  id: activity.id,
  sport: activity.sport,
  name: activity.name,
  startedAt: new Date(activity.startedAt),
  durationSeconds: activity.durationSeconds,
  distanceMeters: activity.distanceMeters,
  trainingLoad: activity.trainingLoad ?? null,
  averageHeartRate: activity.averageHeartRate ?? null,
  averagePower: activity.averagePower ?? null,
  workoutId:
    activity.match?.status === 'matched' ||
    activity.match?.status === 'replaced'
      ? activity.match.workoutId
      : null,
  match: activity.match ?? null,
  elevationGainMeters: activity.elevationGainMeters ?? null,
  provider: activity.provider ?? null,
  deviceName: activity.deviceName ?? null,
  best20MinutePower: activity.best20MinutePower ?? null,
  paceByHeartRate: activity.paceByHeartRate ?? null,
  timeInZones: activity.timeInZones ?? null,
  bestEfforts: activity.bestEfforts ?? null,
  powerCurve: activity.powerCurve ?? null,
  exercises: activity.exercises ?? null,
  effort: activity.effort ?? null,
  bestsHidden: activity.bestsHidden ?? false,
  hiddenEfforts: activity.hiddenEfforts ?? [],
  question: activity.question ?? null,
})

const ATHLETE_PROFILE_ID = 1

// Whole on every page, so the phone holds exactly what TrainWise copied from Intervals.icu.
const replaceThresholds = (
  db: PhoneDatabase,
  thresholds: Thresholds | null
): void => {
  const held = db.select().from(schema.athleteProfile).get()
  // The same copy as the phone holds; rewriting it would only redraw every screen that shows it.
  if (
    thresholds !== null &&
    held?.thresholdsMirroredAt.getTime() === Date.parse(thresholds.mirroredAt)
  )
    return
  clearTable(db, schema.sportThresholds)
  clearTable(db, schema.athleteProfile)
  if (thresholds === null) return
  db.insert(schema.athleteProfile)
    .values({
      id: ATHLETE_PROFILE_ID,
      restingHeartRate: thresholds.restingHeartRate,
      thresholdsMirroredAt: new Date(thresholds.mirroredAt),
    })
    .run()
  for (const sport of thresholds.sports)
    db.insert(schema.sportThresholds)
      .values({
        ...sport,
        setAt: sport.setAt === null ? null : new Date(sport.setAt),
      })
      .run()
}

const AVAILABILITY_ID = 1

const sameRows = (a: readonly unknown[], b: readonly unknown[]) =>
  JSON.stringify(a) === JSON.stringify(b)

// Whole on every page; the same as the phone holds is left alone, so no screen redraws for nothing.
const replaceAvailability = (
  tx: PhoneDatabase,
  availability: Availability | null
): void => {
  const rows =
    availability === null ? [] : [{ id: AVAILABILITY_ID, ...availability }]
  const held = tx.select().from(schema.confirmedAvailability).all()
  if (sameRows(held, rows)) return
  for (const table of [schema.confirmedAvailability, schema.availability]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

const CHOSEN_SPORTS_ID = 1

// Whole on every page, as Availability is.
const replaceChosenSports = (
  tx: PhoneDatabase,
  chosen: ChosenSports | null
): void => {
  const rows =
    chosen === null
      ? []
      : [
          {
            id: CHOSEN_SPORTS_ID,
            sports: chosen.sports,
            // An API from before the Strength Focus sends none, which is lower body.
            strengthFocus: chosen.strengthFocus ?? 'lower body',
          },
        ]
  const held = tx.select().from(schema.confirmedChosenSports).all()
  if (sameRows(held, rows)) return
  for (const table of [schema.confirmedChosenSports, schema.chosenSports]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

const COACH_SETTINGS_ID = 1

// Whole on every page, as the Chosen Sports are.
const replaceCoachSettings = (
  tx: PhoneDatabase,
  settings: CoachSettings | null
): void => {
  const rows = settings === null ? [] : [{ id: COACH_SETTINGS_ID, ...settings }]
  const held = tx.select().from(schema.confirmedCoachSettings).all()
  if (sameRows(held, rows)) return
  for (const table of [schema.confirmedCoachSettings, schema.coachSettings]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

const replaceInterruptions = (
  tx: PhoneDatabase,
  interruptions: readonly Interruption[]
): void => {
  // Hermes has no toSorted, so a copy is sorted in place; an API older than Sports Still Possible sends none.
  const rows = interruptions.map((each) => ({
    ...each,
    stillPossible: each.stillPossible ?? [],
  }))
  rows.sort((a, b) => (a.id < b.id ? -1 : 1))
  const held = tx
    .select()
    .from(schema.confirmedInterruptions)
    .orderBy(asc(schema.confirmedInterruptions.id))
    .all()
  if (sameRows(held, rows)) return
  for (const table of [schema.confirmedInterruptions, schema.interruptions]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

const replacePainReports = (
  tx: PhoneDatabase,
  reports: readonly PainReport[]
): void => {
  for (const table of [schema.confirmedPainReports, schema.painReports]) {
    clearTable(tx, table)
    for (const report of reports) tx.insert(table).values(report).run()
  }
}

// Read only, so outside the rebuild: the phone keeps exactly what the page says.
const replaceDeliveries = (
  tx: PhoneDatabase,
  deliveries: readonly WorkoutDelivery[]
): void => {
  const rows = deliveries.map((delivery) => ({
    ...delivery,
    updatedAt: new Date(delivery.updatedAt),
  }))
  const held = tx
    .select()
    .from(schema.workoutDeliveries)
    .orderBy(asc(schema.workoutDeliveries.workoutId))
    .all()
  const sorted = [...rows]
  sorted.sort((a, b) => (a.workoutId < b.workoutId ? -1 : 1))
  if (sameRows(held, sorted)) return
  clearTable(tx, schema.workoutDeliveries)
  for (const row of rows) tx.insert(schema.workoutDeliveries).values(row).run()
}

const replaceMissedWorkouts = (
  tx: PhoneDatabase,
  missed: readonly MissedWorkout[]
): void => {
  const rows = missed.map(({ workoutId, date, reasons = [] }) => ({
    workoutId,
    date,
    reasons,
  }))
  rows.sort((a, b) => (a.workoutId < b.workoutId ? -1 : 1))
  const held = tx
    .select()
    .from(schema.missedWorkouts)
    .orderBy(asc(schema.missedWorkouts.workoutId))
    .all()
  if (sameRows(held, rows)) return
  clearTable(tx, schema.missedWorkouts)
  for (const row of rows) tx.insert(schema.missedWorkouts).values(row).run()
}

// Whole on the last page, so a Workout no longer open simply drops out.
const replaceWorkoutOptions = (
  tx: PhoneDatabase,
  given: readonly WorkoutOptions[],
  checkedAt: Date
): void => {
  clearTable(tx, schema.workoutOptions)
  for (const { workoutId, options } of given)
    tx.insert(schema.workoutOptions)
      .values({ workoutId, options, checkedAt })
      .run()
}

// Into both copies, so with nothing pending the shown table needs no rebuild.
const replaceExerciseChanges = (
  tx: PhoneDatabase,
  given: readonly ExerciseChange[]
): void => {
  for (const table of [
    schema.confirmedExerciseChanges,
    schema.exerciseChanges,
  ]) {
    clearTable(tx, table)
    for (const { exercises, changedAt, ...change } of given)
      tx.insert(table)
        .values({ ...change, edits: exercises, changedAt: new Date(changedAt) })
        .run()
  }
}

// Into both copies, so with nothing pending the shown table needs no rebuild.
const replaceExerciseMarks = (
  tx: PhoneDatabase,
  given: readonly ExerciseMark[]
): void => {
  for (const table of [schema.confirmedExerciseMarks, schema.exerciseMarks]) {
    clearTable(tx, table)
    for (const { markedAt, ...mark } of given)
      tx.insert(table)
        .values({ ...mark, markedAt: new Date(markedAt) })
        .run()
  }
}

// Null once TrainWise holds none, such as after Hevy is disconnected.
const replaceExerciseList = (
  tx: PhoneDatabase,
  given: ExerciseList | null
): void => {
  clearTable(tx, schema.exerciseList)
  if (given !== null)
    tx.insert(schema.exerciseList)
      .values({ id: 1, readAt: given.readAt, exercises: given.exercises })
      .run()
}

/** When TrainWise read the Exercise List the phone holds, as the next Update's query names it, so an unchanged one is not sent again. */
export const heldExerciseListOf = (
  db: PhoneDatabase
): Record<string, string> => {
  const held = db
    .select({ readAt: schema.exerciseList.readAt })
    .from(schema.exerciseList)
    .get()
  return held === undefined ? {} : { [EXERCISE_LIST_PARAMETER]: held.readAt }
}

const readUpdateState = (db: PhoneDatabase) =>
  db
    .select()
    .from(schema.updateState)
    .where(eq(schema.updateState.id, UPDATE_STATE_ID))
    .get()

const writeUpdateState = (
  db: PhoneDatabase,
  state: Omit<typeof schema.updateState.$inferInsert, 'id'>
) =>
  db
    .insert(schema.updateState)
    .values({ id: UPDATE_STATE_ID, ...state })
    .onConflictDoUpdate({ target: schema.updateState.id, set: state })
    .run()

const acceptedIds = (db: PhoneDatabase): string[] =>
  db
    .select({ id: schema.outbox.id })
    .from(schema.outbox)
    .where(eq(schema.outbox.status, 'accepted'))
    .all()
    .map(({ id }) => id)

const IMPORT_PROGRESS_ID = 1

// The Import as the page saw it, replacing what the phone kept; null means there is none.
const writeImportProgress = (
  db: PhoneDatabase,
  progress: ImportProgress | null
) => {
  if (progress === null) {
    clearTable(db, schema.importProgress)
    return
  }
  const row = {
    status: progress.status,
    activities: progress.activities,
    startedAt: new Date(progress.startedAt),
    finishedAt:
      progress.finishedAt === null ? null : new Date(progress.finishedAt),
  }
  db.insert(schema.importProgress)
    .values({ id: IMPORT_PROGRESS_ID, ...row })
    .onConflictDoUpdate({ target: schema.importProgress.id, set: row })
    .run()
}

/** The Import as the last Update saw it, or undefined when there is none. */
export const readImportProgress = (
  db: PhoneDatabase
): typeof schema.importProgress.$inferSelect | undefined =>
  db.select().from(schema.importProgress).get()

/**
 * Stores one page of changes and its cursor together, so a phone that loses
 * signal between pages carries on from the last page it stored. The last page
 * also drops the Commands `settled` names, accepted before this Update began,
 * since what TrainWise made of them has now arrived.
 */
export const storePage = (
  db: PhoneDatabase,
  page: UpdatePage,
  {
    now,
    settled,
    applies,
  }: {
    readonly now: Date
    readonly settled: readonly string[]
    readonly applies: AnyApplies
  }
): void => {
  db.transaction((tx) => {
    const pending = hasPending(tx)
    // Into both, so with nothing pending the shown tables need no rebuild.
    for (const table of [schema.confirmedActivities, schema.activities]) {
      for (const activity of page.activities.changed) {
        const row = toRow(activity)
        tx.insert(table)
          .values(row)
          .onConflictDoUpdate({ target: table.id, set: row })
          .run()
      }
      if (page.activities.removed.length > 0)
        tx.delete(table).where(inArray(table.id, page.activities.removed)).run()
    }
    // Absent from an API older than Thresholds, which leaves what the phone has; read only, so outside the rebuild.
    if (page.thresholds !== undefined) replaceThresholds(tx, page.thresholds)
    // Whole on the last page only, and absent from an older API; both leave what the phone has.
    if (page.thresholdHistory !== undefined)
      replaceThresholdHistory(tx, page.thresholdHistory)
    // Absent from an API older than Goal Events in Updates, which leaves what the phone has.
    if (page.goalEvents !== undefined)
      for (const table of [schema.confirmedGoalEvents, schema.goalEvents])
        replaceGoalEvents(tx, table, page.goalEvents)
    // Absent from an API older than them, which leaves what the phone has.
    if (page.availability !== undefined)
      replaceAvailability(tx, page.availability)
    if (page.chosenSports !== undefined)
      replaceChosenSports(tx, page.chosenSports)
    if (page.coachSettings !== undefined)
      replaceCoachSettings(tx, page.coachSettings)
    if (page.entitlement !== undefined) replaceEntitlement(tx, page.entitlement)
    if (page.consents !== undefined) replaceConsents(tx, page.consents)
    if (page.interruptions !== undefined)
      replaceInterruptions(tx, page.interruptions)
    if (page.seasonPlans !== undefined) replaceSeasonPlans(tx, page.seasonPlans)
    if (page.notPlanned !== undefined) replaceNotPlanned(tx, page.notPlanned)
    if (page.deliveries !== undefined) replaceDeliveries(tx, page.deliveries)
    if (page.missedWorkouts !== undefined)
      replaceMissedWorkouts(tx, page.missedWorkouts)
    if (page.proposals !== undefined) replaceProposals(tx, page.proposals)
    if (page.thresholdProposals !== undefined)
      replaceThresholdProposals(tx, [
        ...page.thresholdProposals,
        ...(page.firstThresholdProposals ?? []),
      ])
    if (page.workoutOptions !== undefined)
      replaceWorkoutOptions(tx, page.workoutOptions, now)
    if (page.raceWeeks !== undefined)
      replaceRaceWeeks(tx, page.raceWeeks, dayOf(now))
    if (page.forecasts !== undefined) replaceForecasts(tx, page.forecasts)
    if (page.insights !== undefined) replaceInsights(tx, page.insights)
    if (page.races !== undefined) replaceRaces(tx, page.races)
    if (page.painReports !== undefined) replacePainReports(tx, page.painReports)
    // Whole on the last page; null once there is none, such as early on Monday before the Week is judged.
    if (page.weeklyReview !== undefined)
      replaceWeeklyReview(tx, page.weeklyReview)
    // Both whole on the last page, so the week is replaced with Readiness rather than merged.
    if (page.readiness !== undefined)
      replaceReadiness(tx, page.readiness, page.wellness ?? [])
    // Null on a day nothing is asked, so yesterday's goes.
    if (page.checkIn !== undefined) replaceCheckIn(tx, page.checkIn)
    // Absent from an API older than them, which leaves what the phone has.
    if (page.coachTurns !== undefined) storeCoachTurns(tx, page.coachTurns)
    if (page.workoutReviews !== undefined)
      replaceWorkoutReviews(tx, page.workoutReviews)
    if (page.exerciseChanges !== undefined)
      replaceExerciseChanges(tx, page.exerciseChanges)
    if (page.exerciseMarks !== undefined)
      replaceExerciseMarks(tx, page.exerciseMarks)
    if (page.exerciseList !== undefined)
      replaceExerciseList(tx, page.exerciseList)
    // After the turns, so a message another phone deleted goes even when this page brought it.
    if (page.conversations !== undefined)
      replaceConversations(tx, page.conversations)
    if (!page.hasMore && settled.length > 0)
      tx.delete(schema.outbox)
        .where(
          and(
            inArray(schema.outbox.id, [...settled]),
            eq(schema.outbox.status, 'accepted')
          )
        )
        .run()
    if (pending) rebuild(tx, applies)
    // Left as it was by an API that predates it.
    if (page.import !== undefined) writeImportProgress(tx, page.import)
    // After Availability and the Chosen Sports, so setup's guards never see the first Update done without what it brought, and bounce.
    // Updated only once caught up, so a screen never claims to be current halfway through.
    writeUpdateState(tx, {
      cursor: page.cursor,
      failure: null,
      ...(page.hasMore ? {} : { updatedAt: now }),
      ...(page.coachLimitRaisedAt === undefined
        ? {}
        : {
            coachLimitRaisedAt:
              page.coachLimitRaisedAt === null
                ? null
                : new Date(page.coachLimitRaisedAt),
          }),
    })
  })
}

/**
 * Updates the phone: asks the API for everything that changed since the last
 * Update, page by page, and stores each page as it arrives.
 */
export const runUpdate = async ({
  db,
  fetchPage,
  applies = COMMAND_APPLIES,
  now = () => new Date(),
}: {
  readonly db: PhoneDatabase
  /** `held` names the Season Plan Versions the phone has and their format, as query parameters, so the API can leave them out. */
  readonly fetchPage: (
    cursor: string | null,
    held: Record<string, string>
  ) => Promise<ApiResult<UpdatePage>>
  readonly applies?: AnyApplies
  readonly now?: () => Date
}): Promise<UpdateOutcome> => {
  // Only these: one accepted while the Update runs may come after the pages it fetches.
  const settled = acceptedIds(db)
  const fail = (
    failure: Failure,
    said: typeof schema.updateState.$inferInsert.failure = failure.reason
  ): Failure => {
    try {
      writeUpdateState(db, { failure: said })
    } catch (error) {
      // With a full disk nothing can be written, and the caller must still hear that it failed, to try again.
      reportError(error)
    }
    return failure
  }
  let restarted = false
  for (;;) {
    const cursor = readUpdateState(db)?.cursor ?? null
    const result = await fetchPage(cursor, {
      ...heldSeasonPlansOf(db),
      ...heldExerciseListOf(db),
    })
    // A cursor the API cannot read, such as one from a build it rolled back, starts over from the beginning, once.
    if (!result.ok && result.status === 400 && cursor !== null && !restarted) {
      restarted = true
      writeUpdateState(db, { cursor: null })
      continue
    }
    if (!result.ok) return fail(result)
    // A page that promises more without moving on would have the phone ask forever.
    if (result.data.hasMore && result.data.cursor === cursor)
      return fail({ ok: false, reason: 'failed' })
    try {
      storePage(db, result.data, { now: now(), settled, applies })
    } catch (error) {
      reportError(error)
      return fail({ ok: false, reason: 'failed' }, 'not stored')
    }
    if (!result.data.hasMore) return { ok: true }
  }
}
