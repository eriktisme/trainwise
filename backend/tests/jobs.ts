import type { TestEnvironment } from '@evandam93/dev-env'
import { Client, type QueryResultRow } from 'pg'

/*
 * How long a test waits for a positive signal before it fails. Waiting ends
 * as soon as the signal comes, so a passing test never spends it; it is long
 * because a machine busy with other worktrees' tests and simulators can be
 * several times slower, while budget.ts still holds each file to its budget.
 */
export const PATIENCE_MS = 30_000

/** Fires one of the jobs Worker's Cron Triggers, as Cloudflare would on its schedule, at `at` or now. */
export const runCron = async (
  environment: TestEnvironment,
  cron: string,
  at?: Date
): Promise<void> => {
  const url = environment.services.jobs?.url
  if (url === undefined) throw new Error('The jobs Worker is not running.')
  const time = at === undefined ? '' : `&time=${at.getTime()}`
  const response = await fetch(
    `${url}/cdn-cgi/local/scheduled?cron=${encodeURIComponent(cron)}${time}`
  )
  if (response.status !== 200)
    throw new Error(`The ${cron} run failed with ${response.status}.`)
}

/** Runs a query as the owner until its rows pass the check, since the Worker answers in its own time. */
export const waitForRows = async (
  ownerUrl: string,
  query: string,
  done: (rows: QueryResultRow[]) => boolean,
  timeoutMs = PATIENCE_MS
): Promise<QueryResultRow[]> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    const deadline = performance.now() + timeoutMs
    for (;;) {
      const { rows } = await client.query(query)
      if (done(rows)) return rows
      if (performance.now() > deadline)
        throw new Error(
          `Still waiting on ${query}, which last answered ${JSON.stringify(rows)}.`
        )
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  } finally {
    await client.end()
  }
}

/** Waits until a run sending the Athlete's Workouts has taken the lease and let it go, since the row stays once freed. */
export const leaseFreed = (ownerUrl: string, athleteId: string) =>
  waitForRows(
    ownerUrl,
    `select lease from providers.delivery_leases where athlete_id = '${athleteId}'`,
    (rows) => rows.length === 1 && rows[0]?.lease === null
  )

export const asOwner = async (
  ownerUrl: string,
  query: string,
  values: unknown[] = []
): Promise<QueryResultRow[]> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    return (await client.query(query, values)).rows
  } finally {
    await client.end()
  }
}
