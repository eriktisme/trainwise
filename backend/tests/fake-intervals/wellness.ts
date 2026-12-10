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
  // The window of every list asked for, in order, as `oldest/newest`.
  const listed: string[] = []
  // Holds the next list asked for until a test lets it go, as a slow answer would.
  let holding = false
  let held = 0
  // A resting heart rate one account answers for every day, so a test can tell which account a stored value came from.
  const marked = new Map<string, number>()

  app.get('/api/v1/athlete/:id/wellness.json', async (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || athleteOf(token) === undefined)
      return c.json({ error: 'unauthorized' }, 401)
    if (c.req.param('id') !== athleteOf(token))
      return c.json({ error: 'forbidden' }, 403)
    const oldest = c.req.query('oldest') ?? ''
    const newest = c.req.query('newest') ?? '9999-12-31'
    listed.push(`${oldest}/${newest}`)
    if (holding) {
      holding = false
      held += 1
      // Polls rather than awaits a promise another request resolves, which workerd does not allow.
      const until = Date.now() + 60_000
      const isHeld = () => held > 0 && Date.now() < until
      while (isHeld()) await new Promise((resolve) => setTimeout(resolve, 20))
      held = 0
    }
    // Made at the first request: a Worker's clock reads 1970 while it starts up.
    records ??= fakeWellness(DEFAULT_DAYS)
    const fields = (c.req.query('fields') ?? '').split(',').filter(Boolean)
    const mark = marked.get(c.req.param('id'))
    return c.json(
      records
        .filter((record) => record.id >= oldest && record.id <= newest)
        .map((record) =>
          mark === undefined ? record : { ...record, restingHR: mark }
        )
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
  // Before /:day, which would take them as a day.
  app.post('/_fake/wellness/hold', (c) => {
    holding = true
    return c.json({ holding })
  })
  app.post('/_fake/wellness/release', (c) => {
    held = 0
    return c.json({ held })
  })
  app.post('/_fake/wellness/mark', async (c) => {
    const { account, restingHR } = await c.req.json<{
      account: string
      restingHR: number
    }>()
    marked.set(account, restingHR)
    return c.json({ account, restingHR })
  })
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
  app.get('/_fake/wellness/requests', (c) => c.json({ listed, held }))
}
