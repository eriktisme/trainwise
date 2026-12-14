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
}

export const log = (entry: LogEntry): void => {
  // oxlint-disable-next-line no-console -- console is how a Worker writes a log line.
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }))
}

const NAME = /^\w{1,60}$/
const CODE = /^[\w.-]{1,40}$/

const oneIdentity = (error: unknown): string => {
  if (!(error instanceof Error)) return `thrown ${typeof error}`
  const name = NAME.test(error.name) ? error.name : 'Error'
  const code: unknown =
    Reflect.get(error, 'code') ?? Reflect.get(error, 'status')
  if (
    (typeof code === 'string' && CODE.test(code)) ||
    (typeof code === 'number' && Number.isInteger(code))
  )
    return `${name} ${code}`
  return name
}

/*
 * What a log line may say about an error: its class and code, and those of
 * what caused it, never its message. A message can carry SQL with its values,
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
