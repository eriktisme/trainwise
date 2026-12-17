import { z } from 'zod'

/** A time of day on the phone's own clock, as `HH:MM`, such as `07:30`. */
export const ClockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export type ClockTime = z.infer<typeof ClockTime>

/**
 * How the Coach reaches the Athlete and what it may do on its own, as
 * `GLOSSARY.md` defines Coach Settings. Changing the plan, sending Workouts
 * and changing Goal Events always wait for the Athlete, so none is a setting.
 */
export const CoachSettings = z.object({
  /** Notify when a Proposal of either kind waits. */
  notifyProposals: z.boolean(),
  /** Notify when a question after an Activity waits. */
  notifyQuestions: z.boolean(),
  /** Notify when today's Check-in waits; it still waits on Home with this off. */
  notifyCheckIns: z.boolean(),
  /** Notify when TrainWise notices something; it still shows in the app with this off. */
  notifyInsights: z.boolean(),
  /** Notify on Monday morning when the Weekly Review is ready; it is still kept with this off. */
  notifyWeeklyReview: z.boolean(),
  /** Notify once when a Workout Review is written; it still waits in the app with this off. */
  notifyWorkoutReviews: z.boolean(),
  /** Remind the Athlete of today's Workout at `reminderAt`, on days with one. */
  dailyReminder: z.boolean(),
  reminderAt: ClockTime,
  /** Hold every Notification from `quietFrom` until `quietUntil`, which may cross midnight. */
  quietHours: z.boolean(),
  quietFrom: ClockTime,
  quietUntil: ClockTime,
  /** Ask a question after an Activity that departed from its Workout. */
  lookAtActivities: z.boolean(),
  /** Draft Proposals for Missed Workouts and Thresholds that moved, unasked. */
  prepareProposals: z.boolean(),
})

export type CoachSettings = z.infer<typeof CoachSettings>

/** The payload of the Command that changes Coach Settings: only those it names, so two phones' changes both stay. */
export const SetCoachSettings = CoachSettings.partial()

export type SetCoachSettings = z.infer<typeof SetCoachSettings>

/** What an Athlete who never changed them has: what TrainWise did before they could choose, and no reminder. */
export const DEFAULT_COACH_SETTINGS: CoachSettings = {
  notifyProposals: true,
  notifyQuestions: true,
  notifyCheckIns: true,
  notifyInsights: true,
  notifyWeeklyReview: true,
  notifyWorkoutReviews: true,
  dailyReminder: false,
  reminderAt: '07:30',
  quietHours: true,
  quietFrom: '22:00',
  quietUntil: '07:00',
  lookAtActivities: true,
  prepareProposals: true,
}
