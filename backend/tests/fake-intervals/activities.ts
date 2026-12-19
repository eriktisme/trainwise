import type { Hono } from 'hono'

/** About two a day, going back from now, so a phone shows a believable history. */
const DEFAULT_HISTORY = 400

const TYPES = ['Run', 'Ride', 'WeightTraining', 'Run', 'Yoga', 'VirtualRide']

const pad = (n: number) => String(n).padStart(2, '0')

const HOUR_MS = 60 * 60 * 1000

// Intervals.icu writes the Athlete's local time without a zone; the fake Athlete lives at UTC+1.
const localTime = (at: Date, offsetHours = 1) => {
  const local = new Date(at.getTime() + offsetHours * HOUR_MS)
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`
}

/** Real histories hold what the paging must cope with: Activities from Strava and a trip to another time zone. */
export interface HistoryShape {
  /** Every so many is from Strava, which Intervals.icu's API lists as a stub with no time or data. */
  readonly stravaEvery?: number
  /** And these, by position, such as the last of a page. */
  readonly stravaAt?: readonly number[]
  /** Activities this far back, by position, were recorded at UTC-6, so they sort by local time out of UTC order. */
  readonly travel?: { readonly from: number; readonly to: number }
  /** Lists the two newest the wrong way round, which Intervals.icu never should. */
  readonly unordered?: boolean
  /** The newest one's number in its ID, so another account's history has IDs of its own, as Intervals.icu's are unique. */
  readonly newestId?: number
  /** Moves the whole history this many days further back, such as out of the week a Season Plan starts in. */
  readonly daysBack?: number
}

const isStrava = (index: number, shape: HistoryShape) =>
  (shape.stravaEvery !== undefined && index % shape.stravaEvery === 0) ||
  (shape.stravaAt?.includes(index) ?? false)

/** How many of the fake history the Import can keep: all but the Strava stubs. */
export const importable = (count: number, shape: HistoryShape = {}) =>
  Array.from({ length: count }, (_, index) => index).filter(
    (index) => !isStrava(index, shape)
  ).length

// Mostly easy, as Intervals.icu's default seven Zones would split it; a power Zone's time comes with its sweet spot, `SS`.
const fakeZoneTimes = (moving: number, heartRate: boolean, power: boolean) => {
  const seconds = [0.2, 0.5, 0.15, 0.1, 0.05, 0, 0].map((share) =>
    Math.round(moving * share)
  )
  return {
    ...(heartRate
      ? {
          lthr: 163,
          icu_hr_zones: [132, 145, 151, 161, 166, 172, 182],
          icu_hr_zone_times: seconds,
        }
      : {
          pace_zones: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999],
          pace_zone_times: seconds,
        }),
    ...(power
      ? {
          icu_power_zones: [55, 75, 90, 105, 120, 150, 999],
          icu_zone_times: [
            ...seconds.map((secs, index) => ({ id: `Z${index + 1}`, secs })),
            { id: 'SS', secs: seconds[3] },
          ],
        }
      : {}),
  }
}

/** The fake Athlete's history, newest first by local start time, the same every time for the same count. */
export const fakeHistory = (
  count: number,
  now = Date.now(),
  shape: HistoryShape = {}
) => {
  const day = 24 * 60 * 60 * 1000
  const lastMidnight = (Math.floor(now / day) - (shape.daysBack ?? 0)) * day
  const listed = Array.from({ length: count }, (_, index) => {
    const type = TYPES[index % TYPES.length] ?? 'Run'
    const start = new Date(
      lastMidnight -
        Math.floor(index / 2) * day -
        (index % 2 === 0 ? 6 : 10) * HOUR_MS
    )
    const travelling =
      shape.travel !== undefined &&
      index >= shape.travel.from &&
      index < shape.travel.to
    const local = localTime(start, travelling ? -6 : 1)
    const id = `i${(shape.newestId ?? 900000) - index}`
    if (isStrava(index, shape))
      return {
        local,
        activity: {
          id,
          source: 'STRAVA',
          _note: 'STRAVA activities are not available via the API',
        },
      }
    const moving = 1800 + (index % 7) * 600
    const endurance = type === 'Run' || type.endsWith('Ride')
    // Some runs without a heart rate strap and some rides without a power meter, as real histories have.
    const heartRate = type === 'Run' && index % 18 !== 9
    const power =
      type === 'VirtualRide' || (type === 'Ride' && index % 24 !== 7)
    return {
      local,
      activity: {
        id,
        start_date: start.toISOString().replace('.000Z', 'Z'),
        start_date_local: local,
        type,
        name: `${type === 'WeightTraining' ? 'Strength' : type} ${count - index}`,
        moving_time: moving,
        elapsed_time: moving + 120,
        ...(endurance
          ? {
              distance: type === 'Run' ? moving * 3.1 : moving * 8.4,
              device_name:
                type === 'Run' ? 'Garmin Forerunner 965' : 'Garmin Edge 840',
            }
          : {}),
        ...(heartRate || type.endsWith('Ride')
          ? { average_heartrate: 138 + (index % 11) }
          : {}),
        // Indoors climbs nothing.
        ...(type === 'Run' || type === 'Ride'
          ? { total_elevation_gain: 20 + ((index * 37) % 400) }
          : {}),
        ...(power ? { icu_average_watts: 190 + (index % 30) } : {}),
        ...(endurance
          ? fakeZoneTimes(moving, heartRate || type.endsWith('Ride'), power)
          : {}),
        icu_training_load: Math.round(moving / 45),
      },
    }
  })
  // As Intervals.icu sorts: by local start time, newest first.
  const sorted = listed
    .toSorted((a, b) => (a.local < b.local ? 1 : a.local > b.local ? -1 : 0))
    .map((entry) => ({ ...entry.activity, local: entry.local }))
  const [first, second, ...rest] = sorted
  return shape.unordered === true && first !== undefined && second !== undefined
    ? [second, first, ...rest]
    : sorted
}

interface Failure {
  readonly status: number
  times: number
  /** How many requests to answer first. */
  after?: number
  readonly retryAfter?: string
}

interface Listed {
  readonly token: string | undefined
  readonly newest: string | null
  readonly status: number
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const DAY_MS = 24 * 60 * 60 * 1000

// How many days ago an Activity started, so the fake Athlete grows fitter towards today.
const daysAgo = (startDate: unknown) =>
  typeof startDate === 'string'
    ? Math.max(0, (Date.now() - Date.parse(startDate)) / DAY_MS)
    : 0

/*
 * A run's streams, made up from its averages: heart rate climbing through the
 * run, and speed rising with heart rate, a little faster at the same heart
 * rate the more recent the run, so pace at a heart rate improves over time.
 */
const fakeStreams = (activity: Record<string, unknown>) => {
  const moving = Number(activity.moving_time ?? 0)
  const average = Number(activity.average_heartrate ?? 0)
  const fitter = 1 - Math.min(daysAgo(activity.start_date), 365) / 3650
  const time = Array.from({ length: moving }, (_, second) => second)
  const heartrate = time.map((second) =>
    Math.round(average - 12 + (24 * second) / Math.max(moving, 1))
  )
  return [
    { type: 'time', data: time },
    { type: 'heartrate', data: average > 0 ? heartrate : null },
    {
      type: 'velocity_smooth',
      data: heartrate.map(
        (bpm) => Math.round(((bpm - 60) / 30) * fitter * 1000) / 1000
      ),
    },
  ]
}

/**
 * Intervals.icu's list of Activities, with the controls a test needs: how
 * long the history is, failing the next requests, holding one until a test
 * lets it go, and every request it answered.
 */
export const addFakeActivities = (
  app: Hono,
  athleteOf: (token: string) => string | undefined
): void => {
  const isLive = (token: string) => athleteOf(token) !== undefined
  // Only an upload says when Intervals.icu got it, so the made-up history never looks missed by webhooks.
  let history:
    | (ReturnType<typeof fakeHistory>[number] & { created?: string })[]
    | undefined
  let failure: Failure | undefined
  let holding = false
  // The token whose runs' streams to hold instead of pages, so a test catches one Athlete's measuring part-way.
  let holdingStreamsOf: string | undefined
  // Every streams request held, by its token, and when the hold began and ended.
  const heldStreams: { token: string; from: number; until?: number }[] = []
  // How many requests to answer before holding the next.
  let holdAfter = 0
  let held = 0
  let paceMs = 0
  const listed: Listed[] = []
  // Every Activity asked for by ID, in order, whether or not the token worked.
  const fetched: string[] = []
  // Every run whose streams were asked for, so a test sees measuring under way.
  const streamed: string[] = []

  app.get('/api/v1/athlete/:id/activities', async (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    const newest = c.req.query('newest') ?? null
    const answer = (status: number) => {
      listed.push({ token, newest, status })
      return status
    }
    if (token === undefined || !isLive(token))
      return c.json({ error: 'unauthorized' }, answer(401) as 401)
    if (c.req.param('id') !== athleteOf(token) && c.req.param('id') !== '0')
      return c.json({ error: 'forbidden' }, answer(403) as 403)
    if (c.req.query('oldest') === undefined)
      return c.json({ error: 'oldest is required' }, answer(400) as 400)
    if (holding && holdAfter > 0) holdAfter -= 1
    else if (holding) {
      held += 1
      // Polls rather than awaits a promise another request resolves, which workerd does not allow.
      const until = Date.now() + 9000
      const isHeld = () => holding && Date.now() < until
      while (isHeld()) await sleep(20)
      held -= 1
    }
    if (paceMs > 0) await sleep(paceMs)
    if (failure !== undefined && (failure.after ?? 0) > 0)
      failure.after = (failure.after ?? 0) - 1
    else if (failure !== undefined && failure.times > 0) {
      failure.times -= 1
      const { status, retryAfter } = failure
      return c.json(
        { error: 'failed on purpose' },
        answer(status) as 500,
        retryAfter === undefined ? {} : { 'Retry-After': retryAfter }
      )
    }
    // Still answered when the token was revoked while the request waited, so a test sees a late request.
    if (!isLive(token))
      return c.json({ error: 'unauthorized' }, answer(401) as 401)
    // Made at the first request: a Worker's clock reads 1970 while it starts up, which dated the default history then.
    history ??= fakeHistory(DEFAULT_HISTORY)
    const limit = Number(c.req.query('limit') ?? history.length)
    const fields = (c.req.query('fields') ?? '').split(',').filter(Boolean)
    const page = history
      .filter(
        (activity) =>
          (newest === null || activity.local <= newest) &&
          activity.local >= (c.req.query('oldest') ?? '')
      )
      .slice(0, limit)
      .map(({ local: _local, ...activity }) =>
        fields.length === 0
          ? activity
          : Object.fromEntries(
              Object.entries(activity).filter(([field]) =>
                fields.includes(field)
              )
            )
      )
    answer(200)
    return c.json(page)
  })

  app.get('/api/v1/activity/:id', (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    fetched.push(c.req.param('id'))
    if (token === undefined || !isLive(token))
      return c.json({ error: 'unauthorized' }, 401)
    if (failure !== undefined && failure.times > 0) {
      failure.times -= 1
      const { status, retryAfter } = failure
      return c.json(
        { error: 'failed on purpose' },
        status as 500,
        retryAfter === undefined ? {} : { 'Retry-After': retryAfter }
      )
    }
    history ??= fakeHistory(DEFAULT_HISTORY)
    const found = history.find((activity) => activity.id === c.req.param('id'))
    if (found === undefined) return c.json({ error: 'not found' }, 404)
    const {
      local: _local,
      icu_intervals,
      ...activity
    } = found as typeof found & {
      icu_intervals?: unknown
    }
    // Intervals.icu sends an Activity's intervals only when asked for them.
    return c.json(
      c.req.query('intervals') === 'true'
        ? { ...activity, icu_intervals: icu_intervals ?? [] }
        : activity
    )
  })

  // A run's streams, as /api/v1/activity/{id}/streams.json answers them.
  app.get('/api/v1/activity/:id/streams.json', async (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    streamed.push(c.req.param('id'))
    if (token !== undefined && token === holdingStreamsOf) {
      const record: (typeof heldStreams)[number] = { token, from: Date.now() }
      heldStreams.push(record)
      held += 1
      // Longer than a test's patience, so a test that waits on something else fails before it ends.
      const until = Date.now() + 60_000
      const isHeld = () => holdingStreamsOf === token && Date.now() < until
      while (isHeld()) await sleep(20)
      held -= 1
      record.until = Date.now()
    }
    if (token === undefined || !isLive(token))
      return c.json({ error: 'unauthorized' }, 401)
    history ??= fakeHistory(DEFAULT_HISTORY)
    const found = history.find((activity) => activity.id === c.req.param('id'))
    if (found === undefined) return c.json({ error: 'not found' }, 404)
    return c.json(fakeStreams(found))
  })

  // Each ride's best power for the durations asked, between two local days, as Intervals.icu answers it.
  app.get('/api/v1/athlete/:id/activity-power-curves.json', (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || !isLive(token))
      return c.json({ error: 'unauthorized' }, 401)
    const oldest = c.req.query('oldest') ?? ''
    const newest = c.req.query('newest') ?? ''
    const secs = (c.req.query('secs') ?? '1200').split(',').map(Number)
    history ??= fakeHistory(DEFAULT_HISTORY)
    const curves = history.flatMap((activity) => {
      const watts = (activity as { icu_average_watts?: number })
        .icu_average_watts
      const moving = (activity as { moving_time?: number }).moving_time ?? 0
      return watts !== undefined &&
        activity.local >= oldest &&
        activity.local <= newest
        ? [
            {
              id: activity.id,
              start_date_local: activity.local,
              // Held for long enough only on a ride as long as the duration.
              watts: secs.map((each) =>
                moving >= each
                  ? Math.round(
                      watts * 1.1 -
                        daysAgo(
                          (activity as { start_date?: string }).start_date
                        ) /
                          20
                    )
                  : 0
              ),
            },
          ]
        : []
    })
    return c.json({ secs, curves })
  })

  // Each run's fastest time over the distances asked, in the shape a real answer had: `secs` holds only the distances the run covered.
  app.get('/api/v1/athlete/:id/activity-pace-curves.json', (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || !isLive(token))
      return c.json({ error: 'unauthorized' }, 401)
    const oldest = c.req.query('oldest')
    const newest = c.req.query('newest')
    // As Intervals.icu answers a request without either.
    const missing =
      oldest === undefined
        ? 'oldest'
        : newest === undefined
          ? 'newest'
          : undefined
    if (oldest === undefined || newest === undefined)
      return c.json(
        {
          status: 422,
          error: `Required request parameter '${missing}' for method parameter type String is not present`,
        },
        422
      )
    const distances = (c.req.query('distances') ?? '').split(',').map(Number)
    history ??= fakeHistory(DEFAULT_HISTORY)
    const curves = history.flatMap((activity) => {
      const { type, distance, moving_time } = activity as {
        type?: string
        distance?: number
        moving_time?: number
      }
      return type === 'Run' &&
        distance !== undefined &&
        moving_time !== undefined &&
        activity.local.slice(0, 10) >= oldest &&
        activity.local.slice(0, 10) <= newest
        ? [
            {
              id: activity.id,
              start_date_local: activity.local,
              weight: 70,
              // A shorter stretch of a run is a little faster, as Riegel's relation has it.
              secs: distances
                .filter((meters) => meters <= distance)
                .map((meters) =>
                  Math.round(moving_time * (meters / distance) ** 1.06)
                ),
            },
          ]
        : []
    })
    return c.json({ distances, gap: false, curves })
  })

  // An Activity the watch just synced, newest of all, as an upload to Intervals.icu adds it.
  app.post('/_fake/activities/upload', async (c) => {
    const {
      id,
      type = 'Run',
      name,
      startedAt,
      createdAt,
      moving = 2400,
      intervals,
      watts,
    } = await c.req.json<{
      id: string
      type?: string
      name?: string
      /** When it started, as an ISO 8601 time; now when left out. */
      startedAt?: string
      /** When Intervals.icu got it, as an ISO 8601 time; now when left out. */
      createdAt?: string
      moving?: number
      /** The parts Intervals.icu told apart, as its API sends them. */
      intervals?: readonly Record<string, string | number | null>[]
      /** A ride's average power, from a power meter, which also sets its best 20 minutes. */
      watts?: number
    }>()
    const start = startedAt === undefined ? new Date() : new Date(startedAt)
    history = [
      {
        id,
        start_date: start.toISOString().replace(/\.\d{3}Z$/, 'Z'),
        start_date_local: localTime(start),
        type,
        name: name ?? `Uploaded ${type}`,
        moving_time: moving,
        elapsed_time: moving + 60,
        distance: moving * 3.1,
        average_heartrate: 144,
        icu_training_load: 52,
        created: createdAt ?? new Date().toISOString(),
        local: localTime(start),
        ...(intervals === undefined ? {} : { icu_intervals: intervals }),
        ...(watts === undefined ? {} : { icu_average_watts: watts }),
      },
      ...(history ?? fakeHistory(DEFAULT_HISTORY)),
    ]
    return c.json({ id })
  })
  // As the Athlete renames it, corrects its type, or Intervals.icu recalculates its load.
  app.post('/_fake/activities/:id/change', async (c) => {
    const change = await c.req.json<Record<string, string | number | null>>()
    const id = c.req.param('id')
    history = (history ?? fakeHistory(DEFAULT_HISTORY)).map((activity) =>
      activity.id === id ? { ...activity, ...change } : activity
    )
    return c.json({ id })
  })
  app.post('/_fake/activities/:id/delete', (c) => {
    const id = c.req.param('id')
    history = (history ?? fakeHistory(DEFAULT_HISTORY)).filter(
      (activity) => activity.id !== id
    )
    return c.json({ id })
  })
  // For the app's flows: removes what earlier runs uploaded, by the start of their IDs, and says which went.
  app.post('/_fake/activities/delete', async (c) => {
    const { prefixes } = await c.req.json<{ prefixes: readonly string[] }>()
    const all = history ?? fakeHistory(DEFAULT_HISTORY)
    const ids = all
      .filter(({ id }) => prefixes.some((prefix) => id.startsWith(prefix)))
      .map(({ id }) => id)
    history = all.filter(({ id }) => !ids.includes(id))
    return c.json({ ids })
  })

  app.post('/_fake/history', async (c) => {
    const { count, ...shape } = await c.req.json<
      { count: number } & HistoryShape
    >()
    history = fakeHistory(count, Date.now(), shape)
    return c.json({ count })
  })
  app.post('/_fake/activities/fail', async (c) => {
    failure = await c.req.json<Failure>()
    return c.json(failure)
  })
  app.post('/_fake/activities/hold', async (c) => {
    const { after, streamsOf } = await c.req.json<{
      after?: number
      /** Holds the streams of runs asked for with this token instead of pages. */
      streamsOf?: string
    }>()
    if (streamsOf !== undefined) {
      holdingStreamsOf = streamsOf
      return c.json({ holding: true })
    }
    holdAfter = after ?? 0
    holding = true
    return c.json({ holding })
  })
  app.post('/_fake/activities/release', (c) => {
    holding = false
    holdingStreamsOf = undefined
    return c.json({ holding })
  })
  // For the simulator: slows every page, so progress shows on Home.
  app.post('/_fake/activities/pace', async (c) => {
    paceMs = (await c.req.json<{ ms: number }>()).ms
    return c.json({ paceMs })
  })
  app.get('/_fake/activities/requests', (c) =>
    c.json({
      listed,
      held,
      fetched,
      streamed,
      // workerd never tells a Worker its caller gave up, so a test reads how long each was held.
      heldStreams: heldStreams.map(({ token, from, until }) => ({
        token,
        heldForMs: (until ?? Date.now()) - from,
      })),
    })
  )
}
