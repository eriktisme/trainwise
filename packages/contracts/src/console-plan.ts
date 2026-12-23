import type { Bounded } from './console-delivery'

/** Monday to Sunday in the Athlete's time zone, with what they did. What was planned is a part of a Version's plan, which the console never reads. */
export interface ConsoleWeek {
  /** Its Monday and Sunday, as YYYY-MM-DD. */
  readonly startsOn: string
  readonly endsOn: string
  /** The IANA zone the phone last sent, or null when it sent none and the Week is counted in UTC. */
  readonly timeZone: string | null
  /** The Training Load of its Activities so far. */
  readonly doneLoad: number
}

/** One Version of the Season Plan, without what it plans or was made from, which can hold health data, or its ID, which the console API never answers. */
export interface ConsoleVersion {
  /** `kept draft` is the Version accepting the Draft before it made, since that Draft planned days already begun differently. */
  readonly madeBy: 'first plan' | 'draft' | 'kept draft' | 'proposal'
  readonly engineVersion: string
  readonly draftedAt: string
  /** `kept` when accepting it made the Version after it, and `replaced` when another came before they answered. */
  readonly standing:
    | 'current'
    | 'accepted'
    | 'kept'
    | 'waiting'
    | 'declined'
    | 'replaced'
  /** When they accepted or declined it; null when they did neither. */
  readonly answeredAt: string | null
}

/** One Proposal to change the Season Plan, without its changes and reasons, which can hold health data, or its ID, which the console API never answers. */
export interface ConsoleProposal {
  readonly draftedAt: string
  /** `waiting` when it has no answer and is for the current Version; one replaced and one withdrawn read the same, since why one was withdrawn can be health data. */
  readonly standing:
    | 'waiting'
    | 'accepted'
    | 'declined'
    | 'replaced or withdrawn'
  /** When they accepted or declined it; null when they did neither. */
  readonly answeredAt: string | null
}

/** A Goal Event without its name, which is the Athlete's own words. */
export interface ConsoleGoalEvent {
  readonly id: string
  readonly date: string
  readonly sport: 'running' | 'cycling'
  readonly distanceMeters: number
  readonly priority: 'A' | 'B' | 'C'
}

/** The Season Plan tab of an Athlete's page. */
export interface SeasonPlanTab {
  readonly week: ConsoleWeek
  /** Whether they ever accepted a Season Plan, which the listed Versions may be too few to show. */
  readonly planAccepted: boolean
  /** From today on, soonest first. */
  readonly goalEvents: readonly ConsoleGoalEvent[]
  /** Newest first. */
  readonly versions: Bounded<ConsoleVersion>
  /** Newest first. */
  readonly proposals: Bounded<ConsoleProposal>
}
