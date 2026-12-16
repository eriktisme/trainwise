import type { Insight } from '@/domain/contexts/coaching/domain/insight'
import type {
  KeptWeek,
  Proposal,
  SeasonPlanVersion,
  ThresholdProposal,
} from '@/domain/contexts/planning'
import type {
  CheckInAnswered,
  CheckInQuestion,
  Condition,
  Forecast,
  Readiness,
  Reason,
  Workout,
} from '@/domain/engine'

/** What a Proposal answers, from the reasons it was drafted with. */
export type ProposalFor = 'missed workouts' | 'easier day' | 'other'

export const proposalFor = (proposal: Proposal): ProposalFor =>
  proposal.reasons.some(({ code }) => code === 'missed-workout')
    ? 'missed workouts'
    : proposal.reasons.some(({ code }) => code === 'readiness')
      ? 'easier day'
      : 'other'

/**
 * One thing that happened in a fast-forwarded season, in the order it
 * happened: what the athlete did, and every decision TrainWise made about
 * it. The report is drawn from these, and a check of the season reads them.
 */
export type Observation =
  | {
      readonly kind: 'event'
      readonly day: string
      readonly label: string
    }
  | {
      /** A Version drafted, then approved or declined by the policy; the first is always approved, as setting up does. */
      readonly kind: 'season plan'
      readonly day: string
      readonly version: SeasonPlanVersion
      readonly answer: 'approved' | 'declined' | 'refused'
      /** The Version in force once it is approved, which keeps the days already planned up to today; null otherwise. */
      readonly current: SeasonPlanVersion | null
    }
  | {
      readonly kind: 'readiness'
      readonly day: string
      /** Before any answer to a Check-in. */
      readonly first: Readiness
      /** After the Check-in was answered, or the same as `first` when none was asked. */
      readonly readiness: Readiness
      readonly checkIn: {
        readonly questions: readonly CheckInQuestion[]
        readonly answers: readonly CheckInAnswered[]
      } | null
    }
  | {
      /** A Proposal drafted, or why none was: `status` is the planning context's own answer. */
      readonly kind: 'proposal'
      readonly day: string
      readonly for: ProposalFor
      readonly status: string
      /** The rules a rejected one broke, or why one was not drafted. */
      readonly why: readonly string[]
      readonly proposal: Proposal | null
      readonly withdrawn: number
    }
  | {
      readonly kind: 'answer'
      readonly day: string
      readonly proposal: Proposal
      readonly answer: 'approved' | 'declined'
      /** Accepted, or the refusal's reason. */
      readonly outcome: string
    }
  | {
      /** A Missed Workout answered without a Proposal, since every Resolution was a skip. */
      readonly kind: 'skipped'
      readonly day: string
      readonly workoutId: string
      readonly date: string
      readonly sport: string
      readonly reasons: readonly Reason[]
    }
  | {
      /** Matching marked a Workout missed, or no longer missed. */
      readonly kind: 'missed'
      readonly day: string
      readonly workoutId: string
      readonly date: string
      readonly sport: string
      readonly missed: boolean
    }
  | {
      /** A Workout planned for the day, and what the athlete did of it, null when they did not. */
      readonly kind: 'workout'
      readonly day: string
      readonly key: string
      readonly workoutId: string
      readonly workout: Workout
      readonly done: {
        readonly minutes: number
        readonly trainingLoad: number
      } | null
    }
  | {
      /** A Threshold Proposal and the athlete's answer; approved, they set it at the Provider. */
      readonly kind: 'threshold'
      readonly day: string
      readonly proposal: ThresholdProposal
      readonly answer: 'approved' | 'declined'
      readonly outcome: string
    }
  | {
      readonly kind: 'forecast'
      readonly day: string
      readonly goalEventId: string
      readonly forecast: Forecast
    }
  | {
      /** An Insight raised, reopened within its grace, or passed, as the Update that morning kept it. */
      readonly kind: 'insight'
      readonly day: string
      readonly change: 'raised' | 'reopened' | 'passed'
      readonly insight: Insight
    }
  | {
      /** A Week judged kept or not, at 04:00 on the Monday after it, as matching closes it. */
      readonly kind: 'kept week'
      readonly day: string
      readonly week: KeptWeek
    }
  | {
      /** Closes a Week, Monday to Sunday, or the season's last part of one. */
      readonly kind: 'week'
      readonly startsOn: string
      readonly endsOn: string
      /** The Training Load the approved plan held for the Week the morning it began. */
      readonly plannedAtStart: number
      /** The Training Load of the Workouts planned on each day, as that day began. */
      readonly planned: number
      readonly done: number
      readonly workouts: number
      readonly workoutsDone: number
      readonly condition: Condition | null
    }
