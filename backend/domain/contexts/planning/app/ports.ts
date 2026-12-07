import type { GoalEvent } from '../domain/goal-event'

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
