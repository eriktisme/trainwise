import { type Connection, INTERVALS } from '../domain/connection'
import type { RequestBudget } from './import'
import type {
  AthletesConnections,
  IntervalsAthleteApi,
  Secrets,
} from './ports'

// Longer than this, and the queue waits instead, so a busy budget never holds a consumer.
const LONGEST_WAIT_MS = 10_000

/** How Intervals.icu answered one request sent with an Athlete's own token. */
export type IntervalsAnswer<T> =
  | { readonly outcome: 'answered'; readonly value: T }
  /** The token no longer works, such as after the Athlete removed TrainWise at Intervals.icu. */
  | { readonly outcome: 'refused' }
  /** The token works, but this one thing is not the Athlete's to read, as a 403 on one Activity says. */
  | { readonly outcome: 'forbidden' }
  /** Intervals.icu answered 429, asking TrainWise to wait this long, from its Retry-After. */
  | { readonly outcome: 'rate limited'; readonly retryAfterMs: number }
  | { readonly outcome: 'unavailable' }

export interface AskIntervalsPorts {
  readonly athleteId: string
  /** Each opens a transaction of its own, so none waits on Intervals.icu. */
  readonly connections: Pick<AthletesConnections, 'find' | 'markLost'>
  readonly secrets: Pick<Secrets, 'openToken'>
  /** Reads the Athlete's account, which every working token may, to tell a lost Connection from one refused request. */
  readonly account: IntervalsAthleteApi
  /** The same budget every Import asks, so no job pushes TrainWise past Intervals.icu's limits. */
  readonly budget: RequestBudget
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

/** What asking came to; only `answered` heard back, and only `unavailable` is worth trying again. */
export type Asking<T> =
  | {
      readonly outcome: 'answered'
      readonly value: T
      readonly connection: Connection
    }
  | {
      readonly outcome:
        | 'not connected'
        | 'lost'
        | 'refused'
        | 'forbidden'
        | 'unopenable'
    }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

type Unavailable = { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

/*
 * Sends one request to Intervals.icu for the Athlete, with their own token,
 * after the request budget allows it, holding no transaction. A Connection
 * already lost is never called. A refused token marks it lost, so nothing
 * calls Intervals.icu for the Athlete again until they reconnect; unless the
 * request read the account itself, one more budgeted read of the account must
 * be refused too, so one odd answer about one Activity never loses it.
 */
export const askIntervals = async <T>(
  ports: AskIntervalsPorts,
  ask: (
    accessToken: string,
    providerAthleteId: string
  ) => Promise<IntervalsAnswer<T>>,
  { accountLevel = false }: { readonly accountLevel?: boolean } = {}
): Promise<Asking<T>> => {
  const connection = await ports.connections.find(INTERVALS)
  if (connection === undefined) return { outcome: 'not connected' }
  if (connection.lostAt !== null) return { outcome: 'lost' }
  const token = await ports.secrets
    .openToken(connection.sealedAccessToken, ports.athleteId)
    .catch(() => undefined)
  if (token === undefined) return { outcome: 'unopenable' }
  const answer = await withinBudget(ports, () =>
    ask(token, connection.providerAthleteId)
  )
  if (answer.outcome === 'refused') {
    const confirmed = accountLevel
      ? answer
      : await withinBudget(ports, async () => {
          const read = await ports.account.athlete(
            token,
            connection.providerAthleteId
          )
          return read.outcome === 'found'
            ? { outcome: 'answered', value: read.athlete }
            : read
        })
    if (confirmed.outcome === 'refused' || confirmed.outcome === 'forbidden') {
      await ports.connections.markLost(
        INTERVALS,
        connection.connectedAt,
        new Date(ports.now())
      )
      return { outcome: 'refused' }
    }
    // The account still reads, so that refusal was this request's alone, and a later try may get through.
    return confirmed.outcome === 'unavailable' && 'retryAfterSeconds' in confirmed
      ? confirmed
      : { outcome: 'unavailable' }
  }
  if (answer.outcome !== 'answered') return answer
  const { sealedAccessToken: _token, ...withoutToken } = connection
  return { outcome: 'answered', value: answer.value, connection: withoutToken }
}

// Waits for the budget, then asks; a 429 holds every Import and Sync back as long, as an Import does.
const withinBudget = async <T>(
  ports: AskIntervalsPorts,
  ask: () => Promise<IntervalsAnswer<T>>
): Promise<
  | Exclude<IntervalsAnswer<T>, { readonly outcome: 'rate limited' | 'unavailable' }>
  | Unavailable
> => {
  const waitMs = (await ports.budget.reserve()) - ports.now()
  if (waitMs > LONGEST_WAIT_MS)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(waitMs / 1000),
    }
  if (waitMs > 0) await ports.sleep(waitMs)
  const answer = await ask()
  if (answer.outcome === 'rate limited') {
    await ports.budget.pauseUntil(ports.now() + answer.retryAfterMs)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(answer.retryAfterMs / 1000),
    }
  }
  if (answer.outcome === 'unavailable') return { outcome: 'unavailable' }
  return answer as Exclude<
    IntervalsAnswer<T>,
    { readonly outcome: 'rate limited' | 'unavailable' }
  >
}
