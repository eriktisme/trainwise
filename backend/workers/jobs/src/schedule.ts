/** What each Cron Trigger in wrangler.json runs; a cron missing here fails its run. */
export const SCHEDULE = {
  // Picks up whatever a producer recorded and nothing has relayed yet, then asks for matching where a day reached 04:00.
  '0 * * * *': 'relay',
  '30 3 * * *': 'nightly run',
} as const

export type Run = (typeof SCHEDULE)[keyof typeof SCHEDULE]

export const runOf = (cron: string): Run | undefined =>
  Object.hasOwn(SCHEDULE, cron)
    ? SCHEDULE[cron as keyof typeof SCHEDULE]
    : undefined
