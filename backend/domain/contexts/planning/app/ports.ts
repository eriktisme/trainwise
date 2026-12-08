import type { PlanInput } from '@/domain/engine'

import type { GoalEvent } from '../domain/goal-event'
import type { SeasonPlanVersion } from '../domain/season-plan'

/** A Goal Event as stored, kept after it is removed so a repeated command cannot bring it back. */
export interface StoredGoalEvent {
  readonly event: GoalEvent
  readonly removed: boolean
}

export interface AthletesGoalEvents {
  /** Finds one of the Athlete's Goal Events, removed or not, by its ID. */
  readonly find: (id: string) => Promise<StoredGoalEvent | null>
  /** How many of the Athlete's Goal Events are not removed. */
  readonly countLive: () => Promise<number>
  /** Fails with a unique violation when its ID is taken, even by another Athlete, which the sync context answers as `already exists`. */
  readonly add: (event: GoalEvent) => Promise<void>
  readonly change: (event: GoalEvent) => Promise<void>
  readonly remove: (id: string, at: Date) => Promise<void>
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
}

export interface SeasonPlanPorts {
  readonly seasonPlans: AthletesSeasonPlans
  /** What the Training Engine plans from, starting on a day; null while the Athlete has no Availability. */
  readonly inputFor: (startsOn: string) => Promise<PlanInput | null>
  readonly now: () => Date
}
