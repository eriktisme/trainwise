import { z } from 'zod'

/**
 * How far the Import of the Athlete's history from Intervals.icu has got,
 * as each page of an Update carries it.
 */
export const ImportProgress = z.object({
  /** Running until every Activity is in, then done; failed once it gave up retrying. */
  status: z.enum(['running', 'done', 'failed']),
  /** How many Activities it has brought in so far. */
  activities: z.int().nonnegative(),
  /** When the Athlete connected and it began, as an ISO 8601 time in UTC. */
  startedAt: z.iso.datetime(),
  /** When it finished, done or failed, or null while it runs. */
  finishedAt: z.iso.datetime().nullable(),
})

export type ImportProgress = z.infer<typeof ImportProgress>
