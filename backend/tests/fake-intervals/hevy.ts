import type { Context, Hono } from 'hono'

/** The API key of the one Hevy account the fake starts with; make another through `/_fake/hevy/keys`. */
export const FAKE_HEVY_KEY = 'fake-hevy-key'

export const FAKE_HEVY_USER = 'hevy-user-1'

// A free account's limit, from the spec's 403 on POST /v1/routines.
const FREE_ROUTINES = 4

interface Routine {
  readonly id: string
  readonly user: string
  title: string
  folder_id: number | null
  notes: string | null
  exercises: unknown[]
  readonly created_at: string
  updated_at: string
}

interface Workout {
  readonly id: string
  readonly user: string
  title: string
  routine_id: string | null
  start_time: string
  end_time: string
  updated_at: string
  readonly created_at: string
}

type Event =
  | { readonly at: string; readonly type: 'updated'; readonly workout: Workout }
  | {
      readonly at: string
      readonly type: 'deleted'
      readonly id: string
      readonly user: string
    }

/*
 * A stand-in for Hevy's public API, https://developers.hevy.com/openapi.json,
 * served by the same Worker as the fake Intervals.icu, so a test, the local
 * environment and the simulator connect Hevy with no account anywhere. It
 * keeps routine folders, routines and workouts per API key's account, ten to
 * a page as Hevy pages them, and its `/_fake/hevy` paths let a test finish a
 * workout, revoke a key or fail the next requests.
 */
export const addFakeHevy = (app: Hono): void => {
  const keys = new Map<string, string>([[FAKE_HEVY_KEY, FAKE_HEVY_USER]])
  const folders: {
    id: number
    user: string
    title: string
    index: number
    created_at: string
    updated_at: string
  }[] = []
  const routines: Routine[] = []
  const workouts: Workout[] = []
  const events: Event[] = []
  const failing: number[] = []
  let nextFolderId = 1000
  let counter = 0

  const now = () => new Date().toISOString()
  const id = (prefix: string) => {
    counter += 1
    return `${prefix}-${crypto.randomUUID()}-${counter}`
  }

  const userOf = (c: Context): string | undefined => {
    const key = c.req.header('api-key')
    return key === undefined ? undefined : keys.get(key)
  }

  // Answers as Hevy would before doing anything: a failure a test asked for, or 401 for a key it does not know.
  const refusal = (c: Context): Response | undefined => {
    const status = failing.shift()
    if (status !== undefined) return c.json({ error: 'failing' }, status as 500)
    if (userOf(c) === undefined)
      return c.json({ error: 'Invalid api key' }, 401)
    return undefined
  }

  const paged = <T>(c: Context, all: readonly T[], name: string) => {
    const page = Number(c.req.query('page') ?? '1')
    const size = Number(c.req.query('pageSize') ?? '10')
    if (!(size >= 1 && size <= 10))
      return c.json({ error: 'Invalid page size' }, 400)
    const pageCount = Math.ceil(all.length / size)
    if (page > Math.max(pageCount, 1))
      return c.json({ error: 'Page not found' }, 404)
    return c.json({
      page,
      page_count: pageCount,
      [name]: all.slice((page - 1) * size, page * size),
    })
  }

  const own = <T extends { user: string }>(rows: readonly T[], user: string) =>
    rows.filter((row) => row.user === user)

  const withoutUser = <T extends { user: string }>({
    user: _user,
    ...rest
  }: T) => rest

  app.get('/v1/user/info', (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const user = userOf(c) ?? ''
    return c.json({
      data: {
        id: user,
        username: 'fake',
        name: 'Fake Lifter',
        url: 'https://hevy.com/user/fake',
        weight_unit: 'kg',
        distance_unit: 'kilometers',
        is_pro: false,
      },
    })
  })

  app.get('/v1/routine_folders', (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    return paged(
      c,
      own(folders, userOf(c) ?? '').map(withoutUser),
      'routine_folders'
    )
  })

  app.post('/v1/routine_folders', async (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const user = userOf(c) ?? ''
    const body = await c.req.json<{ routine_folder?: { title?: string } }>()
    const title = body.routine_folder?.title
    if (typeof title !== 'string' || title === '')
      return c.json({ error: 'title is required' }, 400)
    for (const folder of own(folders, user)) folder.index += 1
    nextFolderId += 1
    const folder = {
      id: nextFolderId,
      user,
      title,
      index: 0,
      created_at: now(),
      updated_at: now(),
    }
    folders.push(folder)
    return c.json(withoutUser(folder), 201)
  })

  app.get('/v1/routines', (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    return paged(c, own(routines, userOf(c) ?? '').map(withoutUser), 'routines')
  })

  type RoutineBody = {
    routine?: {
      title?: string
      folder_id?: number | null
      notes?: string | null
      exercises?: unknown[]
    }
  }

  app.post('/v1/routines', async (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const user = userOf(c) ?? ''
    const { routine } = await c.req.json<RoutineBody>()
    if (routine?.title === undefined)
      return c.json({ error: 'title is required' }, 400)
    if (own(routines, user).length >= FREE_ROUTINES)
      return c.json(
        {
          error: 'routine-limit-exceeded',
          message: 'Free accounts are limited to 4 routines.',
        },
        403
      )
    const made: Routine = {
      id: id('routine'),
      user,
      title: routine.title,
      folder_id: routine.folder_id ?? null,
      notes: routine.notes ?? null,
      exercises: routine.exercises ?? [],
      created_at: now(),
      updated_at: now(),
    }
    routines.push(made)
    return c.json({ routine: withoutUser(made) }, 201)
  })

  app.get('/v1/routines/:id', (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const found = own(routines, userOf(c) ?? '').find(
      (each) => each.id === c.req.param('id')
    )
    if (found === undefined) return c.json({ error: 'Routine not found' }, 404)
    return c.json({ routine: withoutUser(found) })
  })

  app.put('/v1/routines/:id', async (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const found = own(routines, userOf(c) ?? '').find(
      (each) => each.id === c.req.param('id')
    )
    if (found === undefined)
      return c.json(
        { error: "Routine doesn't exist or doesn't belong to the user" },
        404
      )
    const { routine } = await c.req.json<RoutineBody>()
    if (routine?.title === undefined)
      return c.json({ error: 'title is required' }, 400)
    found.title = routine.title
    found.notes = routine.notes ?? null
    found.exercises = routine.exercises ?? []
    if (routine.folder_id !== undefined) found.folder_id = routine.folder_id
    found.updated_at = now()
    return c.json({ routine: withoutUser(found) })
  })

  app.get('/v1/workouts/events', (c) => {
    const refused = refusal(c)
    if (refused !== undefined) return refused
    const user = userOf(c) ?? ''
    const since = c.req.query('since') ?? '1970-01-01T00:00:00Z'
    const mine = events
      .filter((event) =>
        event.type === 'updated'
          ? event.workout.user === user
          : event.user === user
      )
      .filter((event) => Date.parse(event.at) >= Date.parse(since))
      .toReversed()
      .map((event) =>
        event.type === 'updated'
          ? { type: 'updated', workout: withoutUser(event.workout) }
          : { type: 'deleted', id: event.id, deleted_at: event.at }
      )
    return paged(c, mine, 'events')
  })

  // For tests and the simulator: finishes a workout in the account of `apiKey`, from a routine of its TrainWise folder, the first unless named.
  app.post('/_fake/hevy/workouts', async (c) => {
    const body = await c.req.json<{
      apiKey?: string
      routineId?: string
      title?: string
      startTime?: string
      minutes?: number
    }>()
    const user = keys.get(body.apiKey ?? FAKE_HEVY_KEY)
    if (user === undefined) return c.json({ error: 'no such key' }, 404)
    const trainWise = own(folders, user).find(
      (folder) => folder.title === 'TrainWise'
    )
    const routine =
      own(routines, user).find((each) => each.id === body.routineId) ??
      own(routines, user).find((each) => each.folder_id === trainWise?.id)
    const minutes = body.minutes ?? 40
    const end =
      body.startTime === undefined
        ? Date.now()
        : Date.parse(body.startTime) + minutes * 60_000
    const workout: Workout = {
      id: id('workout'),
      user,
      title: body.title ?? routine?.title ?? 'Workout',
      routine_id: routine?.id ?? null,
      start_time: new Date(end - minutes * 60_000).toISOString(),
      end_time: new Date(end).toISOString(),
      updated_at: now(),
      created_at: now(),
    }
    workouts.push(workout)
    events.push({ at: now(), type: 'updated', workout })
    return c.json({ workout: withoutUser(workout) })
  })

  // For tests: deletes a workout, as the Athlete would in Hevy.
  app.post('/_fake/hevy/workouts/:id/delete', (c) => {
    const at = workouts.findIndex((each) => each.id === c.req.param('id'))
    const [gone] = at === -1 ? [] : workouts.splice(at, 1)
    if (gone === undefined) return c.json({ error: 'no such workout' }, 404)
    events.push({ at: now(), type: 'deleted', id: gone.id, user: gone.user })
    return c.json({ deleted: gone.id })
  })

  // For tests: every folder and routine, by account.
  app.get('/_fake/hevy/routines', (c) => c.json({ folders, routines }))

  // For tests: adds a key for an account, or revokes one, as the Athlete would in Hevy's settings.
  app.post('/_fake/hevy/keys', async (c) => {
    const { key, user, revoke } = await c.req.json<{
      key: string
      user?: string
      revoke?: boolean
    }>()
    if (revoke === true) keys.delete(key)
    else keys.set(key, user ?? FAKE_HEVY_USER)
    return c.json({ keys: keys.size })
  })

  // For tests: the next `times` requests fail with `status`, such as 503 or 429.
  app.post('/_fake/hevy/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({ failing: failing.length })
  })
}
