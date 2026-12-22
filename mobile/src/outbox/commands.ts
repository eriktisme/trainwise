import type {
  Availability,
  ChooseSports,
  Interruption,
  ReportPain,
  SetCoachSettings,
  StillPossibleSport,
} from '@repo/contracts'
import { eq } from 'drizzle-orm'

import { rememberAccepted, rememberDiscarded } from '@/apple-health/accepted'
import * as schema from '@/db/schema'
import { applyAnswerConsent } from '@/consents/rows'
import { readCoachSettings } from '@/notifications/coach-settings'
import { applyAdd, applyChange, applyRemove } from '@/goal-events/rows'
import { applyExplain } from '@/activities/answer'
import { applyRateEffort } from '@/activities/effort'
import { setAnswer } from '@/activities/question'
import { applyApproveProposal, applyDeclineProposal } from '@/plan/proposals'
import {
  applyArchive,
  applyDelete,
  applyPin,
  applyUnarchive,
  applyUnpin,
} from '@/coach/conversations'
import { applyDismissInsight } from '@/insights/rows'
import { applyMarkExercise } from '@/strength/marks'
import { applyChangeWorkoutExercises } from '@/strength/rows'
import { applyHideBests } from '@/progress/bests-rows'
import { applyRecordCheckIn } from '@/readiness/check-in'
import { dayOf } from '@/plan/days'
import { applyHandChange, applyUndoHandChange } from '@/plan/hand-change'
import { applyDecline } from '@/plan/not-planned'
import { applyApprove } from '@/plan/rows'
import {
  applyApproveThresholdProposal,
  applyDeclineThresholdProposal,
} from '@/thresholds/proposals'
import { whyRefused as whyAvailabilityRefused } from '@/availability/rules'
import { inSportOrder, whyRefused as whySportsRefused } from '@/sports/rules'
import {
  endedOn,
  STILL_POSSIBLE_SPORTS,
  whyRefused as whyTimeOffRefused,
} from '@/time-off/rules'
import type { PhoneDatabase } from '@/update/update'
import {
  applyDismissWorkoutReview,
  applyReadWorkoutReview,
} from '@/workout-reviews/rows'

import type { Applies } from './replay'

const AVAILABILITY_ID = 1

const setAvailability = (tx: PhoneDatabase, availability: Availability) => {
  // One TrainWise would refuse never shows, as it would vanish at the next rebuild anyway.
  if (whyAvailabilityRefused(availability) !== undefined) return
  const row = { id: AVAILABILITY_ID, ...availability }
  tx.insert(schema.availability)
    .values(row)
    .onConflictDoUpdate({ target: schema.availability.id, set: row })
    .run()
}

const CHOSEN_SPORTS_ID = 1

// With no Strength Focus the focus stays as it was, as TrainWise keeps it.
const chooseSports = (
  tx: PhoneDatabase,
  { sports, strengthFocus }: ChooseSports
) => {
  if (whySportsRefused(sports) !== undefined) return
  const held = tx.select().from(schema.chosenSports).get()
  const row = {
    id: CHOSEN_SPORTS_ID,
    sports: inSportOrder(sports),
    strengthFocus: strengthFocus ?? held?.strengthFocus ?? 'lower body',
  }
  tx.insert(schema.chosenSports)
    .values(row)
    .onConflictDoUpdate({ target: schema.chosenSports.id, set: row })
    .run()
}

const COACH_SETTINGS_ID = 1

// Only what it names changes, as TrainWise merges them.
const setCoachSettings = (tx: PhoneDatabase, changes: SetCoachSettings) => {
  const row = {
    ...readCoachSettings(tx),
    ...Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined)
    ),
    id: COACH_SETTINGS_ID,
  }
  tx.insert(schema.coachSettings)
    .values(row)
    .onConflictDoUpdate({ target: schema.coachSettings.id, set: row })
    .run()
}

const valid = (interruption: Interruption) =>
  whyTimeOffRefused({
    ...interruption,
    easeBack: interruption.easeBack ?? false,
    stillPossible: interruption.stillPossible ?? [],
    tried: true,
  }) === undefined

// Once each, in one order, as TrainWise keeps them.
const stillPossibleOf = (
  sports: readonly StillPossibleSport[] | undefined
): StillPossibleSport[] =>
  STILL_POSSIBLE_SPORTS.filter((sport) => sports?.includes(sport) === true)

const findInterruption = (tx: PhoneDatabase, id: string) =>
  tx
    .select()
    .from(schema.interruptions)
    .where(eq(schema.interruptions.id, id))
    .get()

const replaceInterruption = (tx: PhoneDatabase, interruption: Interruption) =>
  tx
    .update(schema.interruptions)
    .set(interruption)
    .where(eq(schema.interruptions.id, interruption.id))
    .run()

// Kept for the advice on later pain; only the Training Engine eases it, so its Proposal arrives with an Update.
// Dated when applied, as TrainWise dates it when it arrives, so a replay the next day can move it a day until confirmed.
const reportPain = (tx: PhoneDatabase, report: ReportPain) => {
  tx.insert(schema.painReports)
    .values({ ...report, reportedOn: dayOf(new Date()) })
    .onConflictDoNothing()
    .run()
}

/**
 * What each Command does to the phone's own tables, next to its name in
 * `@repo/contracts`. Type-check fails while a Command has none, as the API's
 * registry does for handlers. Each follows the rules TrainWise applies, so
 * what a screen shows matches what TrainWise will make of it.
 */
export const COMMAND_APPLIES = {
  // It changes nothing TrainWise sends the phone.
  noop: () => undefined,
  addGoalEvent: applyAdd,
  changeGoalEvent: applyChange,
  removeGoalEvent: applyRemove,
  setAvailability,
  chooseSports,
  setCoachSettings,
  // A repeated add leaves the stored one as it is, as TrainWise does.
  addInterruption: (tx, interruption) => {
    if (!valid(interruption)) return
    tx.insert(schema.interruptions)
      .values({
        ...interruption,
        stillPossible: stillPossibleOf(interruption.stillPossible),
      })
      .onConflictDoNothing()
      .run()
  },
  // One that leaves out easeBack or stillPossible keeps the stored value, as TrainWise does.
  changeInterruption: (tx, change) => {
    const current = findInterruption(tx, change.id)
    if (current === undefined) return
    const changed = {
      ...change,
      easeBack: change.easeBack ?? current.easeBack,
      stillPossible:
        change.stillPossible === undefined
          ? current.stillPossible
          : stillPossibleOf(change.stillPossible),
    }
    if (valid(changed)) replaceInterruption(tx, changed)
  },
  endInterruption: (tx, { id, endsOn }) => {
    const current = findInterruption(tx, id)
    const ended = current && endedOn(current, endsOn)
    if (ended !== undefined) replaceInterruption(tx, ended)
  },
  removeInterruption: (tx, { id }) => {
    tx.delete(schema.interruptions).where(eq(schema.interruptions.id, id)).run()
  },
  // Only the Training Engine drafts, so the Draft arrives with an Update.
  draftSeasonPlan: () => undefined,
  approveSeasonPlan: applyApprove,
  declineSeasonPlan: applyDecline,
  explainActivity: applyExplain,
  rateEffort: applyRateEffort,
  hideBests: applyHideBests,
  // "It hurt" carries a Pain Report, kept as `reportPain` keeps one.
  answerActivityQuestion: (tx, answered) => {
    if (answered.answer === 'it-hurt') reportPain(tx, answered.pain)
    setAnswer(tx, answered.activityId, answered.answer)
  },
  approveProposal: applyApproveProposal,
  declineProposal: applyDeclineProposal,
  // Only TrainWise drafts, so the Proposal arrives with an Update.
  draftTestProposal: () => undefined,
  // Only TrainWise plans, so the moved Workout arrives with an Update.
  planTestWorkoutToday: () => undefined,
  // Only TrainWise judges a Week, so the Weekly Review arrives with an Update.
  judgeTestWeek: () => undefined,
  raceTestGoalEvent: () => undefined,
  // Only TrainWise plans and judges, so the season arrives with an Update.
  seedTestSeason: () => undefined,
  // Only the Training Engine drafts, so the Proposal arrives with an Update.
  chooseWorkoutOption: () => undefined,
  applyWorkoutOption: applyHandChange,
  undoWorkoutChange: applyUndoHandChange,
  // Only the Training Engine drafts, so the Proposal arrives with an Update.
  proposeScenario: () => undefined,
  reportPain,
  // Soreness that hurts carries a Pain Report, kept as `reportPain` keeps one.
  recordCheckIn: (tx, recorded) => {
    if (recorded.pain !== undefined) reportPain(tx, recorded.pain)
    applyRecordCheckIn(tx, recorded)
  },
  approveThresholdProposal: applyApproveThresholdProposal,
  declineThresholdProposal: applyDeclineThresholdProposal,
  // The phone keeps no Wellness of its own, so Readiness from it arrives with an Update.
  recordWellness: () => undefined,
  dismissInsight: applyDismissInsight,
  pinConversation: applyPin,
  unpinConversation: applyUnpin,
  archiveConversation: applyArchive,
  unarchiveConversation: applyUnarchive,
  deleteConversation: applyDelete,
  readWorkoutReview: applyReadWorkoutReview,
  dismissWorkoutReview: applyDismissWorkoutReview,
  // Only builds before answerConsent saved it, and it changes nothing TrainWise sends the phone.
  setTrackingChoice: () => undefined,
  answerConsent: applyAnswerConsent,
  changeWorkoutExercises: applyChangeWorkoutExercises,
  markExercise: applyMarkExercise,
} satisfies Applies

/**
 * What a Command records on the phone once TrainWise accepts it, in the
 * same transaction as the answer, for what no Update brings back. A refused
 * one records nothing, so it is sent again once the Athlete dismisses it.
 */
export const COMMAND_ACCEPTS = {
  recordWellness: rememberAccepted,
} satisfies Partial<Applies>

/**
 * What a Command records on the phone when the Athlete discards it as stuck,
 * in the same transaction, so what the phone makes again on its own, such as
 * Apple Health's summaries, does not wedge the outbox again.
 */
export const COMMAND_DISCARDS = {
  recordWellness: rememberDiscarded,
} satisfies Partial<Applies>
