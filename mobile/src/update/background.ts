import {
  FOREGROUND_PARAMETER,
  STILL_POSSIBLE_PARAMETER,
  UpdatePage,
} from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { AppState } from 'react-native'

import { callApi } from '@/api/client'
import { gotNoAnswer } from '@/api/status'
import { activities } from '@/db/schema'
import { readAppleHealth } from '@/apple-health/apple-health'
import { type Database, onClose } from '@/db/database'
import { forgetClosedAnswers } from '@/activities/question'
import { tellOfCheckIns } from '@/notifications/check-ins'
import { tellOfInsights } from '@/notifications/insights'
import { NOTIFIER } from '@/notifications/notifier'
import { tellOfProposals } from '@/notifications/proposals'
import { tellOfQuestions } from '@/notifications/questions'
import { scheduleReminders } from '@/notifications/reminder'
import { scheduleTrialReminder } from '@/notifications/trial'
import { tellOfWeeklyReview } from '@/notifications/weekly-review'
import { tellOfWorkoutReviews } from '@/notifications/workout-reviews'
import { caughtUp, retryLater, sendInBackground, sendNow } from '@/outbox/send'
import { dayOf } from '@/plan/days'
import { trialPrice } from '@/subscription/store'
import * as haptics from '@/ui/haptics'
import { afterUpdate } from '@/product-events/follow'
import { writeWidget } from '@/widgets/write'

import { coalesced, nextFollow, type Seen } from './follow'
import { land, newlyDone } from './landed'
import { pulled, whileRunning } from './running'
import { readImportProgress, runUpdate, type UpdateOutcome } from './update'

const updaters = new WeakMap<Database, () => Promise<UpdateOutcome>>()
// Each database followed, with what to do once TrainWise has answered.
const followed = new WeakMap<Database, () => void>()
const following = new WeakMap<Database, ReturnType<typeof setTimeout>>()
const seen = new WeakMap<Database, Seen>()

/*
 * While an Import runs and the app is in front, Updates come every few
 * seconds, so its progress and the Activities it stores arrive as it goes.
 */
const followImport = (db: Database, outcome: UpdateOutcome): void => {
  if (
    !followed.has(db) ||
    following.has(db) ||
    AppState.currentState !== 'active'
  )
    return
  const next = nextFollow({
    progress: readImportProgress(db),
    outcome,
    seen: seen.get(db),
    now: Date.now(),
  })
  if (next === undefined) {
    seen.delete(db)
    return
  }
  seen.set(db, next.seen)
  following.set(
    db,
    setTimeout(() => {
      following.delete(db)
      void updateNow(db)
    }, next.afterMs)
  )
}

/** Today's Workouts an Activity has carried out, as the phone holds them now. */
const doneToday = (db: Database): Set<string> => {
  const today = dayOf(new Date())
  return new Set(
    db
      .select({
        workoutId: activities.workoutId,
        startedAt: activities.startedAt,
      })
      .from(activities)
      .all()
      .flatMap(({ workoutId, startedAt }) =>
        workoutId !== null && dayOf(startedAt) === today ? [workoutId] : []
      )
  )
}

const update = async (db: Database): Promise<UpdateOutcome> => {
  const before = doneToday(db)
  // Apple Health is read first, so what it holds goes with this send; failing to read it never stops the Update.
  await readAppleHealth(db, {
    opened: AppState.currentState === 'active',
  }).catch((error: unknown) => Sentry.captureException(error))
  // The outbox goes first, so this Update already brings what TrainWise made of the changes just sent.
  const sent = await sendNow(db)
  const unanswered = !sent.ok && gotNoAnswer(sent.reason) ? sent : undefined
  const updated = await runUpdate({
    db,
    // With no answer to the send there is none to an Update either, so the screens hear of it now rather than after a second wait.
    fetchPage: async (cursor, held) =>
      unanswered ??
      callApi(
        `/v1/updates?${new URLSearchParams({
          ...(cursor === null ? {} : { cursor }),
          ...held,
          coachTurns: '1',
          // This build knows gear time off and Sports Still Possible, so TrainWise may send them.
          [STILL_POSSIBLE_PARAMETER]: '1',
          // Only an Update the Athlete opened the app for may decide today's Check-in before the night is in.
          ...(AppState.currentState === 'active'
            ? { [FOREGROUND_PARAMETER]: '1' }
            : {}),
        }).toString()}`,
        UpdatePage
      ),
  })
  if (updated.ok) {
    followed.get(db)?.()
    forgetClosedAnswers(db, dayOf(new Date()))
    afterUpdate(db)
    writeWidget(db)
    // A Workout done while the Athlete has the app open lands with one tap; one the phone held already stays quiet.
    const landed = newlyDone(before, doneToday(db))
    if (landed.length > 0 && AppState.currentState === 'active') {
      land(landed)
      haptics.workoutLanded()
    }
  }
  if (sent.ok && updated.ok) caughtUp(db)
  // A failed send has already asked for a retry; a failed Update after a send that worked asks here.
  else if (
    sent.ok &&
    !updated.ok &&
    (gotNoAnswer(updated.reason) || updated.reason === 'failed')
  )
    retryLater(db)
  followImport(db, updated)
  // Awaited, so a background sync the system wakes the app for posts before it ends; a failure here never fails the Update.
  // Closed meanwhile, such as on signing out, it tells nothing and schedules nothing again.
  if (updated.ok && followed.has(db))
    await Promise.all([
      tellOfProposals(db, NOTIFIER, new Date()),
      tellOfInsights(db, NOTIFIER, new Date()),
      tellOfQuestions(db, NOTIFIER, new Date()),
      tellOfCheckIns(db, NOTIFIER, new Date()),
      tellOfWeeklyReview(db, NOTIFIER, new Date()),
      tellOfWorkoutReviews(db, NOTIFIER, new Date()),
      scheduleReminders(db, NOTIFIER, new Date()),
      scheduleTrialReminder(db, NOTIFIER, trialPrice, new Date()),
    ]).catch((error: unknown) => Sentry.captureException(error))
  return updated
}

/**
 * Tells of today's Check-in again from what the phone holds, without an
 * Update, so answering it offline, or turning Check-ins off, takes away a
 * Notification already scheduled for after quiet hours.
 */
export const retellCheckIn = (db: Database): void => {
  tellOfCheckIns(db, NOTIFIER, new Date()).catch((error: unknown) =>
    Sentry.captureException(error)
  )
}

/**
 * Updates the phone's database now. Asking while an Update is running runs
 * one more right after it, so a change made meanwhile, such as connecting
 * Intervals.icu, is never missed, and a pull to refresh and the app coming to
 * the front together still fetch each page only twice at most.
 */
export const updateNow = (db: Database): Promise<UpdateOutcome> => {
  let updater = updaters.get(db)
  if (updater === undefined) {
    updater = coalesced(() => update(db))
    updaters.set(db, updater)
  }
  return whileRunning(updater)
}

/**
 * Sends the outbox and updates now, each time the app comes back to the
 * front, when the phone gets signal back, and when a failed send is retried,
 * until the database closes. `onReached` runs after each Update that worked.
 */
export const updateInBackground = (
  db: Database,
  onReached: () => void
): void => {
  followed.set(db, onReached)
  sendInBackground(db, () => void updateNow(db))
  void updateNow(db)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void updateNow(db)
  })
  onClose(db, () => {
    // Signed out or erased, nothing scheduled for the person may still come.
    NOTIFIER.silence().catch((error: unknown) => Sentry.captureException(error))
    subscription.remove()
    followed.delete(db)
    clearTimeout(following.get(db))
    following.delete(db)
    seen.delete(db)
  })
}

/** Updates now because the Athlete pulled down for it, so the bar can say when it is done. */
export const pullToUpdate = async (db: Database): Promise<UpdateOutcome> => {
  const outcome = await updateNow(db)
  if (outcome.ok) pulled(new Date())
  return outcome
}
