import { aroundAll } from 'vitest'

import { testClockHeaders, withDaysAhead } from '@/domain/platform/test-clock'

// So the local API reads the same clock as the test that asks it, without each spec passing it on.
const send = globalThis.fetch
globalThis.fetch = (input, init) => {
  const request = new Request(input, init)
  for (const [name, value] of Object.entries(testClockHeaders()))
    request.headers.set(name, value)
  return send(request)
}

const WEDNESDAY = 3

/*
 * Runs a whole spec file, its hooks included, on a Wednesday, today or the
 * next, so a spec that plans from today never fails on only some days of the
 * week. Not for one that compares days with Postgres's now(), which stays in
 * the real week.
 */
export const onFixedWeekday = (): void => {
  aroundAll(async (runFile) => {
    await withDaysAhead((WEDNESDAY - new Date().getUTCDay() + 7) % 7, runFile)
  })
}

/*
 * What happens today can hang on the weekday, as a Season Plan started on a
 * Sunday has a first Week of one day, so a spec that set up today would pass
 * on six days and fail on the seventh. This runs `run` once for each of the
 * seven weekdays, side by side, with the clock that many days ahead here, in
 * the local API and in the jobs Worker's messages.
 */
export const onEveryWeekday = async (
  run: (daysAhead: number) => Promise<void>
): Promise<void> => {
  await Promise.all(
    Array.from({ length: 7 }, (_, days) => withDaysAhead(days, () => run(days)))
  )
}
