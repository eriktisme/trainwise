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

/** One Version of the Season Plan, without what it plans or was made from, which can hold health data. */
export interface ConsoleVersion {
  readonly id: string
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

/** One Proposal to change the Season Plan, without its changes and reasons, which can hold health data. */
export interface ConsoleProposal {
  readonly id: string
  readonly draftedAt: string
  /** `waiting` when it has no answer and is for the current Version; `replaced` when that Version is no longer current. */
  readonly standing:
    | 'waiting'
    | 'accepted'
    | 'declined'
    | 'withdrawn'
    | 'replaced'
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
  /** From today on, soonest first. */
  readonly goalEvents: readonly ConsoleGoalEvent[]
  /** Newest first. */
  readonly versions: readonly ConsoleVersion[]
  /** Newest first. */
  readonly proposals: readonly ConsoleProposal[]
}
