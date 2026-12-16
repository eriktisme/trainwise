/*
 * How many days ahead the local API notices Insights for this phone, so an
 * end-to-end flow can reach one that waits for days, such as the question
 * of what comes next once a race's recovery is over. Development builds
 * only, set from the Try a change screen; it lasts until the app restarts.
 */
let daysAhead = 0

export const lookDaysAhead = (days: number): void => {
  daysAhead = days
}

/** The header that asks for it, or none in a release build or with none set. */
export const testDaysAheadHeader = (
  name: string
): Readonly<Record<string, string>> =>
  __DEV__ && daysAhead > 0 ? { [name]: String(daysAhead) } : {}
