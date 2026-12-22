import { withDaysAhead } from '@/domain/platform/test-clock'

/*
 * What happens today can hang on the weekday, as a Season Plan started on a
 * Sunday has a first Week of one day, so a spec that set up today would pass
 * on six days and fail on the seventh. This runs `run` once for each of the
 * seven weekdays, side by side, with the clock that many days ahead here and,
 * through testClockHeaders, in the local API and the jobs Worker's messages.
 */
export const onEveryWeekday = async (
  run: (daysAhead: number) => Promise<void>
): Promise<void> => {
  await Promise.all(
    Array.from({ length: 7 }, (_, days) => withDaysAhead(days, () => run(days)))
  )
}
