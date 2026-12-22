import type {
  LikelyThreshold,
  PlanInput,
  Reason,
  SeasonPlan,
  ThresholdsInput,
} from '@/domain/engine'

import type { GoalEvent, RaceOfGoalEvent } from '../domain/goal-event'
import type { PainReport } from '../domain/pain'
import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { DayPlanned, SeasonPlanVersion } from '../domain/season-plan'
import type {
  ThresholdAnswer,
  ThresholdProposal,
} from '../domain/threshold-proposal'

export interface AthletesGoalEvents {
  /** Finds one of the Athlete's Goal Events by its ID. */
  readonly find: (id: string) => Promise<GoalEvent | null>
  /** How many Goal Events the Athlete has. */
  readonly count: () => Promise<number>
  /** Fails with a unique violation when its ID is taken, even by another Athlete, which the sync context answers as `already exists`. */
  readonly add: (event: GoalEvent) => Promise<void>
  readonly change: (event: GoalEvent) => Promise<void>
  /** Deletes the Goal Event and its Forecasts, so none of its details stay. */
  readonly remove: (id: string) => Promise<void>
}

export interface GoalEventPorts {
  readonly goalEvents: AthletesGoalEvents
  readonly now: () => Date
}

/** The Athlete's Season Plan Versions, which are only ever added, and their approvals. */
export interface AthletesSeasonPlans {
  /** Holds every other draft or approval for the Athlete off until this transaction ends. */
  readonly lock: () => Promise<void>
  readonly find: (id: string) => Promise<SeasonPlanVersion | null>
  /** The Version the Athlete approved last, or null before they approved any. */
  readonly current: () => Promise<SeasonPlanVersion | null>
  /** The Version drafted last, approved or not. */
  readonly newest: () => Promise<SeasonPlanVersion | null>
  /**
   * Stores a new Version, drafted at the database's clock rather than the
   * transaction's start, so two in one transaction still order. Fails with a
   * unique violation when its ID is taken, even by another Athlete.
   */
  readonly add: (version: Omit<SeasonPlanVersion, 'draftedAt'>) => Promise<void>
  /** Approved at the database's clock, so the Version approved last is always the one approved last. */
  readonly approve: (id: string) => Promise<void>
  /** Records that the Athlete declined a Draft, so it is no longer offered. */
  readonly decline: (id: string) => Promise<void>
  /** When the Athlete declined a Version, or null when they did not. */
  readonly declinedAt: (id: string) => Promise<Date | null>
  /**
   * The Draft declined last, while no Draft was drafted after it, so the
   * changes it held are still saved but not planned; a Version a Proposal's
   * approval made is no Draft, so it never ends one.
   */
  readonly standingDecline: () => Promise<
    (SeasonPlanVersion & { readonly declinedAt: Date }) | null
  >
}

export interface SeasonPlanPorts {
  readonly seasonPlans: AthletesSeasonPlans
  /** What the Training Engine plans from, starting on a day; null while the Athlete has no Availability. */
  readonly inputFor: (startsOn: string) => Promise<PlanInput | null>
  readonly now: () => Date
  /** The Athlete's today, in their time zone: a redraft starts on it, and approving a Draft keeps every day before it as it was, and today too once something on it is done. */
  readonly today: () => Promise<string>
}

export interface ApprovalPorts extends SeasonPlanPorts {
  /** Each day from `from` to `until`, both included, that an approved Version decides, with its Workouts. */
  readonly daysPlanned: (from: string, until: string) => Promise<DayPlanned[]>
  /** The days after `today`, as far as an Activity may stand in for a Workout, that an approved Version decides and that hold a Workout an Activity carried out. */
  readonly daysDoneAfter: (today: string) => Promise<DayPlanned[]>
  /** Whether the Athlete trained today, by an Activity matched to one of its Workouts or any training recorded on it, after which approving keeps today as it was. */
  readonly todayDone: () => Promise<boolean>
}

/** The Athlete's Proposals, which are only ever added, and their answers. */
export interface AthletesProposals {
  readonly find: (
    id: string
  ) => Promise<(Proposal & { readonly answer: ProposalAnswer | null }) | null>
  /** Fails with a unique violation when its ID is taken, even by another Athlete. */
  readonly add: (proposal: Omit<Proposal, 'draftedAt'>) => Promise<void>
  /** Those drafted against the Version and not yet answered, oldest first. */
  readonly waiting: (draftedAgainstId: string) => Promise<Proposal[]>
  /** Records the answer, with the Version approving made. */
  readonly answer: (
    id: string,
    answer: ProposalAnswer,
    versionId: string | null
  ) => Promise<void>
}

export interface ProposalPorts extends SeasonPlanPorts {
  readonly proposals: AthletesProposals
  /** The Athlete's today, before which no change may reach. */
  readonly today: () => Promise<string>
  /** Whether an Activity already stood in for one of today's Workouts, after which none of them may move. */
  readonly todayDone: () => Promise<boolean>
  /** Sets the hours a Week of the Athlete's Availability, as approving a Proposal for more of it does. */
  readonly setHoursPerWeek: (hours: number) => Promise<void>
  /** Takes a day out of an Interruption, as approving a Proposal to train on it does, the later part of one it splits taking `splitId`. */
  readonly takeDayOutOfInterruption: (change: {
    readonly id: string
    readonly day: string
    readonly splitId: string
  }) => Promise<void>
}

/** The Athlete's Pain Reports, which are only ever added. */
export interface AthletesPainReports {
  readonly find: (id: string) => Promise<PainReport | null>
  /** Fails with a unique violation when its ID is taken, even by another Athlete. */
  readonly add: (report: PainReport) => Promise<void>
  /** Those reported on the day or after it, oldest first. */
  readonly since: (day: string) => Promise<PainReport[]>
}

export interface MissedWorkoutPorts extends ProposalPorts {
  /** False once the Athlete turned off preparing Proposals in their Coach Settings. */
  readonly preparesProposals: () => Promise<boolean>
  readonly proposals: AthletesProposals & {
    /** Those drafted on the day or after it, with their answers. */
    readonly draftedSince: (
      day: string
    ) => Promise<(Proposal & { readonly answer: ProposalAnswer | null })[]>
  }
  /** The Athlete's Missed Workouts on these days, both included, from the training context. */
  readonly missedWorkouts: (
    from: string,
    until: string
  ) => Promise<
    readonly {
      readonly workoutId: string
      readonly date: string
      /** How it was answered without a Proposal, such as `skipped`; empty while it waits. */
      readonly reasons: readonly unknown[]
    }[]
  >
  /** Gives a Missed Workout the reasons it was answered with, without a Proposal. */
  readonly noteMissed: (
    workoutId: string,
    reasons: readonly Reason[]
  ) => Promise<void>
  /** The ID of the Athlete's Workout with this key. */
  readonly workoutIdOf: (key: string) => string
}

export interface EasierDayPorts extends ProposalPorts {
  readonly preparesProposals: MissedWorkoutPorts['preparesProposals']
  readonly proposals: MissedWorkoutPorts['proposals']
}

export interface PainPorts extends ProposalPorts {
  readonly painReports: AthletesPainReports
}

/** The Athlete's answers to Threshold Proposals, which are only ever added. */
export interface AthletesThresholdAnswers {
  readonly all: () => Promise<ThresholdAnswer[]>
  /** Fails with a unique violation when the Proposal was answered already. */
  readonly add: (
    proposal: ThresholdProposal,
    answer: ThresholdAnswer['answer'],
    input: ThresholdsInput
  ) => Promise<void>
}

export interface ThresholdProposalPorts {
  readonly answers: AthletesThresholdAnswers
  /** What the Training Engine spots a moved Threshold from, on a day; null before the Thresholds were first copied. */
  readonly inputFor: (today: string) => Promise<ThresholdsInput | null>
  readonly currentPlan: () => Promise<SeasonPlan | null>
  readonly today: () => Promise<string>
  readonly idOf: (likely: LikelyThreshold) => string
  /** The Athlete's day they turned off preparing Proposals in their Coach Settings, or null while it prepares them. */
  readonly proposalsOffSince: () => Promise<string | null>
}

export interface RaceRecoveryPorts extends ProposalPorts {
  readonly preparesProposals: () => Promise<boolean>
  /** The A, B and C Goal Events an Activity carried out from `from` to today, oldest first. */
  readonly races: (from: string) => Promise<readonly RaceOfGoalEvent[]>
}
