import type { GoalEvent } from '../domain/goal-event'

/** A Goal Event as stored, kept after it is removed so a repeated command cannot bring it back. */
export interface StoredGoalEvent {
  readonly event: GoalEvent
  readonly removed: boolean
}

export interface AthletesGoalEvents {
  /** Finds one of the Athlete's Goal Events, removed or not, by its ID. */
  readonly find: (id: string) => Promise<StoredGoalEvent | null>
  /** Adds nothing when a Goal Event with its ID is already stored. */
  readonly add: (event: GoalEvent) => Promise<void>
  readonly change: (event: GoalEvent) => Promise<void>
  readonly remove: (id: string, at: Date) => Promise<void>
}

export interface GoalEventPorts {
  readonly goalEvents: AthletesGoalEvents
  readonly now: () => Date
}
