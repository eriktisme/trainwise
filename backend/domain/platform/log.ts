/** The one log shape: IDs and reasons, never a request body or a person's data. */
export interface LogEntry {
  readonly service: string
  readonly event: string
  readonly userId?: string
  readonly reason?: string
  readonly route?: string
  readonly status?: number
  readonly ms?: number
  /** The app's version and build number, such as `1.4.0+12`, only when the request named one. */
  readonly appVersion?: string
  /** The SQL statements a request sent to Postgres, each a round trip. */
  readonly statements?: number
  readonly messageId?: string
  readonly messageType?: string
  readonly proposalId?: string
  readonly workoutId?: string
  readonly count?: number
  /** A Coach tool, by its name. */
  readonly tool?: string
  /** What a Coach turn used: counts and its effort, never what was said. */
  readonly calls?: number
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly cacheReadTokens?: number
  readonly cacheWriteTokens?: number
  /** Millionths of a dollar. */
  readonly micros?: number
  readonly effort?: string
  /** A webhook's event types, as the Provider names them, so a type TrainWise does not know yet shows. */
  readonly eventTypes?: string
  readonly athleteId?: string
  /** Set once the Athlete is known, so a Synthetic Athlete's made-up use can be left out of what is measured. */
  readonly synthetic?: boolean
  /** How an event ended, such as `applied` or `refused` for a Command, or `sent` for a Delivery. */
  readonly outcome?: string
  /** A Command's name, only one the contract lists. */
  readonly command?: string
  /** From when a Provider said something happened to when TrainWise had it. */
  readonly delayMs?: number
  /** Whether a Workout reached the calendar before its day began for the Athlete. */
  readonly inTime?: boolean
}

/*
 * The lines the service level objectives count, by the exact names Grafana's
 * rules read, as backend/README.md describes under Service level objectives.
 * A rename stops its objective, so log.spec.ts pins each name.
 */
export const OBJECTIVE_EVENTS = {
  requestAnswered: 'request answered',
  commandAnswered: 'command answered',
  activitySynced: 'activity synced',
  activitiesMissedByWebhooks: 'activities missed by webhooks',
  workoutDeliveryEnded: 'workout delivery ended',
  coachAnswered: 'coach answered',
} as const

export type ObjectiveEvent =
  (typeof OBJECTIVE_EVENTS)[keyof typeof OBJECTIVE_EVENTS]

export const log = (entry: LogEntry): void => {
  // oxlint-disable-next-line no-console -- console is how a Worker writes a log line.
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }))
}
