/** The one log shape: IDs and reasons, never a request body or a person's data. */
export interface LogEntry {
  readonly service: string
  readonly event: string
  readonly userId?: string
  readonly reason?: string
  readonly route?: string
  readonly status?: number
  readonly ms?: number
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

const NAME = /^\w{1,60}$/
const CODE = /^[\w.-]{1,40}$/
// A field's path in an answer, such as `icu_intervals.*.average_watts`: names from a schema, never a value.
// A key taken from the data itself, as z.record reads one, would pass too, so a schema never keys on data.
const FIELD = /^(\(root\)|[\w*?]{1,40}(\.[\w*?]{1,40}){0,5})$/
const MOST_FIELDS = 5

// The fields an error says it failed on, such as an UnknownShape's.
const fieldsOf = (error: Error): string => {
  const fields: unknown = Reflect.get(error, 'fields')
  if (!Array.isArray(fields)) return ''
  const named = fields.filter(
    (field): field is string => typeof field === 'string' && FIELD.test(field)
  )
  if (named.length === 0) return ''
  const more = named.length - MOST_FIELDS
  return ` at ${named.slice(0, MOST_FIELDS).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

const oneIdentity = (error: unknown): string => {
  if (!(error instanceof Error)) return `thrown ${typeof error}`
  const name = NAME.test(error.name) ? error.name : 'Error'
  const code: unknown =
    Reflect.get(error, 'code') ?? Reflect.get(error, 'status')
  const fields = fieldsOf(error)
  if (
    (typeof code === 'string' && CODE.test(code)) ||
    (typeof code === 'number' && Number.isInteger(code))
  )
    return `${name} ${code}${fields}`
  return `${name}${fields}`
}

/*
 * What a log line may say about an error: its class, its code and the fields
 * it failed on, and those of what caused it, never its message. A message can carry SQL with its values,
 * a URL with a token in it, or a person's own words.
 */
export const errorIdentity = (error: unknown): string => {
  const chain = [oneIdentity(error)]
  let cause = error instanceof Error ? error.cause : undefined
  while (cause !== undefined && chain.length < 4) {
    chain.push(oneIdentity(cause))
    cause = cause instanceof Error ? cause.cause : undefined
  }
  return chain.join(' < ')
}
