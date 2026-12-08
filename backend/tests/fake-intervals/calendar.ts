import type { Hono } from 'hono'

/*
 * The calendar's bulk event endpoints, in the shapes of Intervals.icu's
 * OpenAPI document at https://intervals.icu/api/v1/docs: createMultipleEvents
 * with `upsert=true`, which updates the event with the same external_id
 * rather than adding one, and deleteEventsBulk by external_id, which ignores
 * one that does not exist. One OAuth app, so every event is the app's own.
 */
interface FakeEvent {
  id: number
  athleteId: string
  external_id: string | null
  category: string
  start_date_local: string
  type: string
  name: string
  description: string
  moving_time: number
}

export const addFakeCalendar = (
  app: Hono,
  holderOf: (
    token: string
  ) => { readonly athleteId: string; readonly scope: string } | undefined
) => {
  const events = new Map<number, FakeEvent>()
  let nextId = 70_001
  // Statuses the next writes answer with, before they are applied, or after when the answer is what gets lost.
  const failing: { status: number; applied: boolean }[] = []
  let writes = 0

  const writer = (authorization: string | undefined, athleteId: string) => {
    const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
    const holder = token === undefined ? undefined : holderOf(token)
    if (holder === undefined) return 401
    if (
      holder.athleteId !== athleteId ||
      !holder.scope.split(',').includes('CALENDAR:WRITE')
    )
      return 403
    return holder.athleteId
  }

  app.post('/api/v1/athlete/:id/events/bulk', async (c) => {
    const failure = failing.shift()
    if (failure?.applied === false)
      return c.json({ error: 'failing' }, failure.status as 503)
    const athleteId = writer(c.req.header('Authorization'), c.req.param('id'))
    if (typeof athleteId === 'number') return c.json({}, athleteId as 401)
    writes += 1
    const upsert = c.req.query('upsert') === 'true'
    const sent = await c.req.json<Omit<FakeEvent, 'id' | 'athleteId'>[]>()
    const answered = sent.map((event) => {
      const existing = upsert
        ? [...events.values()].find(
            (each) =>
              each.athleteId === athleteId &&
              event.external_id !== null &&
              each.external_id === event.external_id
          )
        : undefined
      const id = existing?.id ?? nextId++
      const stored = { ...event, id, athleteId }
      events.set(id, stored)
      return stored
    })
    if (failure !== undefined)
      return c.json({ error: 'failing' }, failure.status as 503)
    return c.json(
      answered.map(({ athleteId: _athlete, ...event }) => ({
        ...event,
        athlete_id: athleteId,
      }))
    )
  })

  app.put('/api/v1/athlete/:id/events/bulk-delete', async (c) => {
    const failure = failing.shift()
    if (failure !== undefined)
      return c.json({ error: 'failing' }, failure.status as 503)
    const athleteId = writer(c.req.header('Authorization'), c.req.param('id'))
    if (typeof athleteId === 'number') return c.json({}, athleteId as 401)
    writes += 1
    const doomed = await c.req.json<{ id?: number; external_id?: string }[]>()
    let deleted = 0
    for (const { id, external_id } of doomed)
      for (const event of [...events.values()])
        if (
          event.athleteId === athleteId &&
          (external_id === undefined
            ? event.id === id
            : event.external_id === external_id) &&
          events.delete(event.id)
        )
          deleted += 1
    return c.json({ eventsDeleted: deleted })
  })

  // For tests: every event on every calendar, soonest first, and how many writes were applied.
  app.get('/_fake/events', (c) =>
    c.json({
      events: [...events.values()].toSorted((a, b) =>
        a.start_date_local === b.start_date_local
          ? a.id - b.id
          : a.start_date_local < b.start_date_local
            ? -1
            : 1
      ),
      writes,
    })
  )

  // For tests: the next `times` writes fail with `status`, such as 503; with `applied`, a sent event is kept and only the answer fails.
  app.post('/_fake/events/fail', async (c) => {
    const {
      status,
      times,
      applied = false,
    } = await c.req.json<{
      status: number
      times: number
      applied?: boolean
    }>()
    for (let i = 0; i < times; i += 1) failing.push({ status, applied })
    return c.json({ failing: failing.length })
  })
}
