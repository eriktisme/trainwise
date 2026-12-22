import type {
  AthleteChecks,
  ConsoleDelivery,
  ProviderDeliveries,
  Unchecked,
} from '@repo/contracts'
import { sql } from 'drizzle-orm'

import { agreedToCoach } from '@/domain/contexts/athletes'
import { monthSpendOf } from '@/domain/contexts/coaching'
import { planStandingOf } from '@/domain/contexts/planning'
import {
  connectionStatesOf,
  deliveriesOf,
  intervalsImportStatusOf,
  type Provider,
} from '@/domain/contexts/providers'
import type { ConsoleScope } from '@/domain/db/connection'
import { isoInstant } from '@/domain/platform/time-zone'

/** Told of a check that broke, for the log and Sentry; one that only took too long is not a fault. */
export type CheckFailed = (check: keyof AthleteChecks, error: unknown) => void

/** The longest any one query of a check may take, waiting for a lock included; each of these reads takes milliseconds. */
export const QUERY_TIMEOUT_MS = 1000

const outcomeOf = (passes: boolean) => (passes ? 'pass' : 'fail')

const instantOrNull = (at: Date | null): string | null =>
  at === null ? null : isoInstant(at)

/** Each Connection as the console shows it. */
export const shownConnectionsOf = async (scope: ConsoleScope) =>
  (await connectionStatesOf(scope)).map(
    ({ provider, connectedAt, lostAt }) => ({
      provider,
      connectedAt: isoInstant(connectedAt),
      lostAt: instantOrNull(lostAt),
    })
  )

/** Each Delivery as the console shows it; `wrong` is decided here alone, so everything that shows one agrees. */
export const shownDeliveriesOf = async (
  scope: ConsoleScope,
  provider: Provider,
  now: Date
): Promise<ConsoleDelivery[]> =>
  (await deliveriesOf(scope, provider, now)).map((each) => ({
    ...each,
    at: isoInstant(each.at),
    wrong: each.status === 'failed' || each.status === 'stopped',
  }))

type Checks = {
  readonly [Check in keyof AthleteChecks]: (
    scope: ConsoleScope,
    now: Date
  ) => Promise<AthleteChecks[Check]>
}

const CHECKS: Checks = {
  coach: async (scope, now) => {
    const on = await agreedToCoach(scope)
    const { reached, ...spend } = await monthSpendOf(scope, now)
    return { outcome: outcomeOf(on && !reached), on, ...spend }
  },
  activities: async (scope) => {
    const connections = await shownConnectionsOf(scope)
    const imported = await intervalsImportStatusOf(scope)
    const connected = connections.some(
      ({ provider }) => provider === 'intervals.icu'
    )
    const lost = connections.some(({ lostAt }) => lostAt !== null)
    // What is wrong for certain comes first; only then does an Import still to finish leave it open.
    if (connected && !lost && imported === undefined)
      return { outcome: 'could not check', why: 'no import' }
    if (connected && !lost && imported === 'running')
      return { outcome: 'could not check', why: 'importing' }
    return {
      outcome: outcomeOf(connected && !lost && imported === 'done'),
      connections,
      importFailed: imported === 'failed',
    }
  },
  delivery: async (scope, now) => {
    const connections = await shownConnectionsOf(scope)
    const sentTo = async (provider: Provider): Promise<ProviderDeliveries> => {
      const connection = connections.find((each) => each.provider === provider)
      return {
        provider,
        connection:
          connection === undefined
            ? 'none'
            : connection.lostAt === null
              ? 'working'
              : 'lost',
        deliveries: await shownDeliveriesOf(scope, provider, now),
      }
    }
    const intervals = await sentTo('intervals.icu')
    const hevy = await sentTo('hevy')
    const providers = [intervals, ...(hevy.connection === 'none' ? [] : [hevy])]
    if (
      providers.some(
        ({ connection, deliveries }) =>
          connection !== 'working' || deliveries.some(({ wrong }) => wrong)
      )
    )
      return { outcome: 'fail', providers }
    // Nothing sent may be right, as in a week of strength, or a Delivery that never ran, and only the plan could tell.
    const silent = providers.find(({ deliveries }) => deliveries.length === 0)
    if (silent !== undefined)
      return {
        outcome: 'could not check',
        why:
          silent.provider === 'hevy' ? 'nothing sent to hevy' : 'nothing sent',
      }
    return { outcome: 'pass', providers }
  },
  plan: async (scope) => {
    const { acceptedAt, draftWaitingSince } = await planStandingOf(scope)
    return {
      outcome: outcomeOf(acceptedAt !== null && draftWaitingSince === null),
      acceptedAt: instantOrNull(acceptedAt),
      draftWaitingSince: instantOrNull(draftWaitingSince),
    }
  },
}

// Postgres's query_canceled, which here only the timeout causes.
const timedOut = (error: unknown): boolean =>
  error instanceof Error &&
  (Reflect.get(error, 'code') === '57014' || timedOut(error.cause))

/**
 * Runs every check for the Athlete the transaction looks at, one after
 * another. Each has a savepoint of its own: Postgres refuses everything
 * after a failed or cancelled query until its savepoint is rolled back,
 * which leaves the audit line, the page and the other checks as they were.
 * One transaction, rather than one for each, so every read stays behind the
 * audit line that names it.
 */
export const checksOf = async (
  scope: ConsoleScope,
  now: Date,
  failed: CheckFailed
): Promise<AthleteChecks> => {
  // Until the transaction ends, so it never reaches the next one on a pooled connection.
  await scope.tx.execute(
    sql`select set_config('statement_timeout', ${String(QUERY_TIMEOUT_MS)}, true)`
  )
  const answer = async <Check extends keyof AthleteChecks>(
    check: Check
  ): Promise<AthleteChecks[Check] | Unchecked> => {
    try {
      return await scope.tx.transaction((tx) =>
        CHECKS[check]({ ...scope, tx }, now)
      )
    } catch (error) {
      if (timedOut(error))
        return { outcome: 'could not check', why: 'timed out' }
      failed(check, error)
      return { outcome: 'could not check', why: 'failed' }
    }
  }
  return {
    coach: await answer('coach'),
    activities: await answer('activities'),
    delivery: await answer('delivery'),
    plan: await answer('plan'),
  }
}
