import { AsyncLocalStorage } from 'node:async_hooks'

/*
 * A clock for tests that need a weekday other than today's, such as a
 * Season Plan whose first Week is one Sunday long. Inside `withDaysAhead`
 * every `new Date()` and `Date.now()` reads that many days later, in the
 * test's own process and, through TEST_CLOCK_HEADER, in the local API. A
 * message recorded there carries it on through TEST_CLOCK_KEY to the local
 * jobs Worker, so all three agree on the Athlete's today. Postgres's own
 * now() is left alone: it orders rows and times leases, never picks a day.
 */

/** Asks the local API to read its clock this many whole days ahead for one request; anywhere but locally it is ignored. */
export const TEST_CLOCK_HEADER = 'Test-Clock-Days-Ahead'

/** Carries the clock in a queued message's payload, and so in every message its handler records; anywhere but locally it is ignored. */
export const TEST_CLOCK_KEY = 'testClockDaysAhead'

const DAY_MS = 86_400_000

const ahead = new AsyncLocalStorage<number>()

let installed = false

// Swapped once, and only once a test clock is asked for, so a deployed Worker keeps the runtime's own Date.
const install = (): void => {
  if (installed) return
  installed = true
  const RealDate = Date
  const now = () => RealDate.now() + (ahead.getStore() ?? 0) * DAY_MS
  class TestDate extends RealDate {
    constructor(...given: unknown[]) {
      if (given.length === 0) super(now())
      else super(...(given as [string | number | Date]))
    }

    static override now(): number {
      return now()
    }

    // A Date the runtime made, such as one a driver parsed before the swap, is still a Date.
    static override [Symbol.hasInstance](value: unknown): boolean {
      return value instanceof RealDate
    }
  }
  globalThis.Date = TestDate as DateConstructor
}

/** Runs `run` with the clock `days` days ahead, for it and everything it starts. */
export const withDaysAhead = <T>(days: number, run: () => T): T => {
  install()
  return ahead.run(days, run)
}

/** The header that asks the local API for the clock `withDaysAhead` set here, or none outside it. */
export const testClockHeaders = (): Record<string, string> => {
  const days = ahead.getStore()
  return days === undefined ? {} : { [TEST_CLOCK_HEADER]: String(days) }
}

/** What a message recorded now carries of the clock `withDaysAhead` set, or nothing outside it. */
export const testClockPayload = (): Record<string, number> => {
  const days = ahead.getStore()
  return days === undefined ? {} : { [TEST_CLOCK_KEY]: days }
}

/** Runs `run` with the clock the request or message asks for, only when the Worker runs locally. */
export const withRequestedClock = <T>(
  environment: string | undefined,
  requested: string | number | boolean | null | undefined,
  run: () => T
): T => {
  const days = Number(requested)
  return environment === 'local' &&
    Number.isInteger(days) &&
    days > 0 &&
    days < 366
    ? withDaysAhead(days, run)
    : run()
}
