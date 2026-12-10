import type { Hono } from 'hono'

/** Two months, so a phone and Readiness have a believable history. */
const DEFAULT_DAYS = 60

const DAY_MS = 24 * 60 * 60 * 1000

type WellnessRecord = { readonly id: string } & Readonly<
  Partial<Record<string, number | string>>
>

/** Made-up wellness, newest first from today, the same every time for the same count; every fifth night has no HRV, as a strap left off would. */
export const fakeWellness = (
  days: number,
  now = Date.now()
): WellnessRecord[] =>
  Array.from({ length: days }, (_, ago) => ({
    id: new Date(now - ago * DAY_MS).toISOString().slice(0, 10),
    sleepSecs: 6 * 3600 + ((ago * 1700) % 7200),
    sleepScore: 60 + ((ago * 7) % 35),
    restingHR: 46 + (ago % 6),
    ...(ago % 5 === 4 ? {} : { hrv: 55 + ((ago * 3) % 20) }),
    // Never read: TrainWise's own Check-in asks how the Athlete feels.
    soreness: 2,
    ctl: 50,
  }))

/**
 * Intervals.icu's list of wellness, one record per local day between
 * `oldest` and today, with `fields` keeping only those asked for and leaving
 * out the empty ones, as Intervals.icu does, and the controls a test needs.
 */
export const addFakeWellness = (
  app: Hono,
  athleteOf: (token: string) => string | undefined
): void => {
  let records: WellnessRecord[] | undefined
  // The `oldest` of every list asked for, in order.
  const listed: string[] = []

  app.get('/api/v1/athlete/:id/wellness.json', (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || athleteOf(token) === undefined)
      return c.json({ error: 'unauthorized' }, 401)
    if (c.req.param('id') !== athleteOf(token))
      return c.json({ error: 'forbidden' }, 403)
    const oldest = c.req.query('oldest') ?? ''
    listed.push(oldest)
    // Made at the first request: a Worker's clock reads 1970 while it starts up.
    records ??= fakeWellness(DEFAULT_DAYS)
    const fields = (c.req.query('fields') ?? '').split(',').filter(Boolean)
    return c.json(
      records
        .filter((record) => record.id >= oldest)
        .toSorted((a, b) => a.id.localeCompare(b.id))
        .map((record) =>
          Object.fromEntries(
            Object.entries(record).filter(
              ([field, value]) =>
                value !== undefined &&
                (fields.length === 0 || fields.includes(field))
            )
          )
        )
    )
  })

  app.post('/_fake/wellness', async (c) => {
    const { days } = await c.req.json<{ days: number }>()
    records = fakeWellness(days)
    return c.json({ days })
  })
  // As a watch syncs a new night, or the Athlete corrects a day: its fields replace the day's, and null removes one.
  app.post('/_fake/wellness/:day', async (c) => {
    const change = await c.req.json<Record<string, number | null>>()
    const id = c.req.param('day')
    const current = records ?? fakeWellness(DEFAULT_DAYS)
    const before = current.find((record) => record.id === id) ?? { id }
    const after = Object.fromEntries(
      Object.entries({ ...before, ...change }).filter(
        ([, value]) => value !== null
      )
    ) as WellnessRecord
    records = [after, ...current.filter((record) => record.id !== id)]
    return c.json(after)
  })
  app.get('/_fake/wellness/requests', (c) => c.json({ listed }))
}
