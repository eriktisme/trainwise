import type { Context, Hono } from 'hono'
import { html } from 'hono/html'

/** Stands in for TrainWise's OAuth app at Hevy, so nothing local or in a test ever reaches it. */
export const FAKE_HEVY_CLIENT = {
  clientId: 'trainwise-local-hevy',
  clientSecret: 'local-only-hevy-client-secret',
} as const

/** The Hevy account an approval connects, unless a test names another through `/_fake/hevy/user`. */
export const FAKE_HEVY_USER = 'hevy-user-1'

// Hevy's own lifetimes, from https://developers.hevy.com/authentication.
const CODE_LIFETIME_MS = 10 * 60 * 1000
const ACCESS_LIFETIME_SECONDS = 3600

const encode = (value: unknown) =>
  btoa(JSON.stringify(value))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const decode = (text: string): unknown => {
  try {
    return JSON.parse(atob(text.replaceAll('-', '+').replaceAll('_', '/')))
  } catch {
    return undefined
  }
}

// A token carries its account, when it was issued and until when it works, so it keeps working after the local backend restarts.
interface Held {
  readonly user: string
  readonly issuedAt: number
  readonly expiresAt: number
  readonly nonce: string
}

const tokenOf = (kind: 'access' | 'refresh', held: Held) =>
  `hevy-${kind}-${encode(held)}`

const heldIn = (
  kind: 'access' | 'refresh',
  token: string
): Held | undefined => {
  const body = new RegExp(`^hevy-${kind}-([\\w-]+)$`).exec(token)?.[1]
  const held = body === undefined ? undefined : decode(body)
  return typeof held === 'object' &&
    held !== null &&
    typeof (held as Held).user === 'string'
    ? (held as Held)
    : undefined
}

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

/** Signs a webhook's body as Hevy does: `sha256=` and the HMAC-SHA256 of the raw body, keyed with the client secret, in hex. */
export const hevySignatureOf = async (body: string, secret: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return `sha256=${hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))}`
}

/*
 * Part of Hevy's built-in exercise list, as an export of GET
 * /v1/exercise_templates published in github.com/johnson4601/AI_Fitness
 * gives it: every exercise TrainWise's catalogue uses, a few it does not,
 * and two cardio machines.
 */
const BUILT_IN: readonly (readonly [
  string,
  string,
  string,
  string,
  string,
  readonly string[],
])[] = [
  [
    '3601968B',
    'Bench Press (Dumbbell)',
    'weight_reps',
    'chest',
    'dumbbell',
    ['triceps', 'shoulders'],
  ],
  [
    'B5D3A742',
    'Bulgarian Split Squat',
    'weight_reps',
    'quadriceps',
    'dumbbell',
    ['glutes', 'hamstrings'],
  ],
  ['D8911FC4', 'Dead Bug', 'reps_only', 'abdominals', 'none', []],
  [
    'F1E57334',
    'Dumbbell Row',
    'weight_reps',
    'lats',
    'dumbbell',
    ['upper_back', 'biceps', 'forearms'],
  ],
  [
    '3D0C7C75',
    'Goblet Squat',
    'weight_reps',
    'quadriceps',
    'dumbbell',
    ['hamstrings', 'glutes'],
  ],
  [
    'D57C2EC7',
    'Hip Thrust (Barbell)',
    'weight_reps',
    'glutes',
    'barbell',
    ['hamstrings', 'quadriceps', 'adductors'],
  ],
  [
    '425805F4',
    'Inverted Row',
    'reps_only',
    'upper_back',
    'machine',
    ['lats', 'biceps', 'forearms'],
  ],
  [
    '70D4EBBF',
    'Jump Squat',
    'reps_only',
    'quadriceps',
    'none',
    ['hamstrings', 'glutes', 'calves'],
  ],
  [
    'F8A0FCCA',
    'Kettlebell Swing',
    'weight_reps',
    'full_body',
    'kettlebell',
    [],
  ],
  [
    '6A6C31A5',
    'Lat Pulldown (Cable)',
    'weight_reps',
    'lats',
    'machine',
    ['upper_back', 'biceps', 'forearms'],
  ],
  [
    'C7973E0E',
    'Leg Press (Machine)',
    'weight_reps',
    'quadriceps',
    'machine',
    ['glutes', 'hamstrings'],
  ],
  [
    '6AC96645',
    'Overhead Press (Dumbbell)',
    'weight_reps',
    'shoulders',
    'dumbbell',
    ['triceps'],
  ],
  [
    '0EFE8162',
    'Pike Pushup',
    'reps_only',
    'shoulders',
    'none',
    ['triceps', 'chest'],
  ],
  ['C6C9B8A0', 'Plank', 'duration', 'abdominals', 'none', []],
  [
    '392887AA',
    'Push Up',
    'reps_only',
    'chest',
    'none',
    ['triceps', 'shoulders'],
  ],
  [
    '2B4B7310',
    'Romanian Deadlift (Barbell)',
    'weight_reps',
    'hamstrings',
    'barbell',
    ['glutes', 'lower_back', 'upper_back', 'lats'],
  ],
  ['0222DB42', 'Rowing Machine', 'distance_duration', 'cardio', 'machine', []],
  ['E3EDA509', 'Side Plank', 'duration', 'abdominals', 'none', []],
  [
    'CBC0D834',
    'Single Leg Glute Bridge',
    'reps_only',
    'glutes',
    'none',
    ['hamstrings', 'quadriceps'],
  ],
  [
    '487B3755',
    'Single Leg Hip Thrust',
    'reps_only',
    'glutes',
    'none',
    ['hamstrings', 'quadriceps'],
  ],
  [
    '238BA231',
    'Single Leg Standing Calf Raise',
    'reps_only',
    'calves',
    'none',
    [],
  ],
  [
    '20C1A3CB',
    'Split Squat (Dumbbell)',
    'weight_reps',
    'quadriceps',
    'dumbbell',
    ['hamstrings', 'glutes'],
  ],
  [
    'D04AC939',
    'Squat (Barbell)',
    'weight_reps',
    'quadriceps',
    'barbell',
    ['hamstrings', 'glutes'],
  ],
  [
    '6DA40660',
    'Standing Calf Raise (Dumbbell)',
    'weight_reps',
    'calves',
    'dumbbell',
    [],
  ],
  ['243710DE', 'Treadmill', 'distance_duration', 'cardio', 'machine', []],
  ['C8706C80', 'Wall Sit', 'duration', 'quadriceps', 'other', ['abdominals']],
]

/** The exercise every fake account made itself in Hevy, so a test can bring in a custom one. */
export const FAKE_CUSTOM_EXERCISE = {
  id: '0b6f3c8e-6c1a-4d4e-9a52-7f1d2c3b4a5e',
  title: 'Landmine Squat',
}

const exerciseTemplates = [
  ...BUILT_IN.map(([id, title, type, primary, equipment, secondary]) => ({
    id,
    title,
    type,
    primary_muscle_group: primary,
    secondary_muscle_groups: secondary,
    equipment,
    is_custom: false,
    thumbnail_url: null,
  })),
  {
    ...FAKE_CUSTOM_EXERCISE,
    type: 'weight_reps',
    primary_muscle_group: 'quadriceps',
    secondary_muscle_groups: ['glutes'],
    equipment: 'barbell',
    is_custom: true,
    thumbnail_url: null,
  },
]

// Hevy's OAuth scopes that TrainWise could use, each modify scope holding its read scope, as Hevy's developer dashboard lists them.
const SCOPES = [
  'read-workout',
  'modify-workout',
  'read-routine',
  'modify-routine',
  'read-exercise',
  'modify-exercise',
  'read-profile',
] as const

type Scope = (typeof SCOPES)[number]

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
  exercises: WorkoutExercise[]
  updated_at: string
  readonly created_at: string
}

interface WorkoutSet {
  readonly index: number
  readonly type: 'warmup' | 'normal' | 'failure' | 'dropset'
  readonly weight_kg: number | null
  readonly reps: number | null
  readonly distance_meters: number | null
  readonly duration_seconds: number | null
  readonly rpe: number | null
  readonly custom_metric: number | null
}

interface WorkoutExercise {
  readonly index: number
  readonly title: string
  readonly notes: string | null
  readonly exercise_template_id: string
  readonly superset_id: number | null
  readonly sets: WorkoutSet[]
}

interface RoutineSet {
  readonly weight_kg?: number | null
  readonly reps?: number | null
  readonly duration_seconds?: number | null
}

interface RoutineExercise {
  readonly exercise_template_id?: string
  readonly sets?: RoutineSet[]
}

// Each planned set done as planned, after one warm-up set at half the weight, as an Athlete following the routine would.
const doneAsPlanned = (exercises: unknown[]): WorkoutExercise[] =>
  (exercises as RoutineExercise[]).map((exercise, index) => {
    const planned = exercise.sets ?? []
    const first = planned[0]
    const set = (
      at: number,
      type: WorkoutSet['type'],
      from: RoutineSet,
      share = 1
    ): WorkoutSet => ({
      index: at,
      type,
      // A set planned by reps in reserve names no weight, so the Athlete picks one, 20 kg here.
      weight_kg:
        from.weight_kg === null || from.weight_kg === undefined
          ? from.reps === null || from.reps === undefined
            ? null
            : 20 * share
          : from.weight_kg * share,
      reps: from.reps ?? null,
      distance_meters: null,
      duration_seconds: from.duration_seconds ?? null,
      rpe: null,
      custom_metric: null,
    })
    const id = exercise.exercise_template_id ?? ''
    return {
      index,
      title:
        exerciseTemplates.find((template) => template.id === id)?.title ??
        'Exercise',
      notes: null,
      exercise_template_id: id,
      superset_id: null,
      sets: [
        ...(first === undefined ? [] : [set(0, 'warmup', first, 0.5)]),
        ...planned.map((each, at) => set(at + 1, 'normal', each)),
      ],
    }
  })

type Event =
  | { readonly at: string; readonly type: 'updated'; readonly workout: Workout }
  | {
      readonly at: string
      readonly type: 'deleted'
      readonly id: string
      readonly user: string
    }

/*
 * A stand-in for Hevy's OAuth app, https://developers.hevy.com/authentication,
 * and its public API, https://developers.hevy.com/openapi.json, served by the
 * same Worker as the fake Intervals.icu, so a test, the local environment and
 * the simulator connect Hevy with no account anywhere. Its consent page and
 * token endpoint sit under /hevy, with single-use codes and single-use
 * refresh tokens; it lists the same exercise templates to every account, one
 * of them custom, and keeps routine folders, routines and workouts per account,
 * ten to a page as Hevy pages them, refuses a request outside the scopes of
 * TrainWise's OAuth app, and its `/_fake/hevy` paths let a test finish a
 * workout, send a signed webhook, take TrainWise's access away, narrow the
 * app's scopes or fail the next requests.
 */
export const addFakeHevy = (app: Hono): void => {
  const codes = new Map<
    string,
    { user: string; redirectUri: string; expiresAt: number }
  >()
  // Kept in memory only: a refresh token is spent once, and an account's access can be taken away.
  const spent = new Set<string>()
  const revokedBefore = new Map<string, number>()
  let nextUser = FAKE_HEVY_USER
  let accessLifetimeSeconds = ACCESS_LIFETIME_SECONDS
  let refreshes = 0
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
  // TrainWise's OAuth app, which asks for every scope it uses unless a test says otherwise.
  let scopes: ReadonlySet<Scope> = new Set(SCOPES)
  let outOfScope = 403
  let nextFolderId = 1000
  let counter = 0

  const now = () => new Date().toISOString()
  const id = (prefix: string) => {
    counter += 1
    return `${prefix}-${crypto.randomUUID()}-${counter}`
  }

  const working = (held: Held | undefined) =>
    held !== undefined &&
    held.expiresAt > Date.now() &&
    held.issuedAt >= (revokedBefore.get(held.user) ?? 0)

  const userOf = (c: Context): string | undefined => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    const held = token === undefined ? undefined : heldIn('access', token)
    return working(held) ? held?.user : undefined
  }

  // Answers as Hevy would before doing anything: a failure a test asked for, 401 for a token it does not take, or a refusal outside the app's scopes.
  const refusal = (c: Context, scope: Scope): Response | undefined => {
    const status = failing.shift()
    if (status !== undefined) return c.json({ error: 'failing' }, status as 500)
    if (userOf(c) === undefined)
      return c.json({ error: 'Invalid access token' }, 401)
    const modify = scope.replace(/^read-/, 'modify-') as Scope
    if (!scopes.has(scope) && !scopes.has(modify))
      return c.json({ error: 'Insufficient scope' }, outOfScope as 403)
    return undefined
  }

  const grant = (user: string, withUser: boolean) => {
    const issuedAt = Date.now()
    const nonce = crypto.randomUUID()
    return {
      access_token: tokenOf('access', {
        user,
        issuedAt,
        expiresAt: issuedAt + accessLifetimeSeconds * 1000,
        nonce,
      }),
      token_type: 'Bearer',
      expires_in: accessLifetimeSeconds,
      refresh_token: tokenOf('refresh', {
        user,
        issuedAt,
        expiresAt: Number.MAX_SAFE_INTEGER,
        nonce,
      }),
      ...(withUser
        ? { user_id: user, username: 'fake_lifter', profile_pic: null }
        : {}),
    }
  }

  app.get('/hevy/oauth/authorize', (c) => {
    const query = c.req.query()
    if (
      query.client_id !== FAKE_HEVY_CLIENT.clientId ||
      query.redirect_uri === undefined ||
      query.state === undefined
    )
      return c.text('This request is missing something Hevy needs.', 400)
    const decide = (approve: boolean) =>
      `/hevy/oauth/decide?${new URLSearchParams({ ...query, approve: String(approve) }).toString()}`
    return c.html(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <meta
              name="viewport"
              content="width=device-width, initial-scale=1"
            />
            <title>Hevy (fake)</title>
            <style>
              body {
                font-family: system-ui, sans-serif;
                margin: 0;
                padding: 24px;
                color: #18181b;
              }
              @media (prefers-color-scheme: dark) {
                body {
                  background: #0f0f11;
                  color: #f4f4f5;
                }
              }
              a {
                display: block;
                text-align: center;
                padding: 14px;
                margin-top: 12px;
                border-radius: 12px;
                font-weight: 600;
                text-decoration: none;
              }
              .approve {
                background: #1d4ed8;
                color: #fff;
              }
              .deny {
                border: 1px solid #a1a1aa;
                color: inherit;
              }
            </style>
          </head>
          <body>
            <h1>Hevy (fake)</h1>
            <p>TrainWise wants to read your workouts and keep your routines.</p>
            <a class="approve" href="${decide(true)}">Allow</a>
            <a class="deny" href="${decide(false)}">Deny</a>
          </body>
        </html>`
    )
  })

  app.get('/hevy/oauth/decide', (c) => {
    const query = c.req.query()
    const back = new URL(query.redirect_uri ?? '')
    if (query.approve !== 'true') {
      back.search = new URLSearchParams({
        error: 'access_denied',
        state: query.state ?? '',
      }).toString()
      return c.redirect(back.toString())
    }
    const code = crypto.randomUUID()
    codes.set(code, {
      user: nextUser,
      redirectUri: query.redirect_uri ?? '',
      expiresAt: Date.now() + CODE_LIFETIME_MS,
    })
    back.search = new URLSearchParams({
      code,
      state: query.state ?? '',
    }).toString()
    return c.redirect(back.toString())
  })

  app.post('/hevy/api/token', async (c) => {
    const body = await c.req.parseBody()
    const form = (name: string) =>
      typeof body[name] === 'string' ? body[name] : undefined
    if (
      form('client_id') !== FAKE_HEVY_CLIENT.clientId ||
      form('client_secret') !== FAKE_HEVY_CLIENT.clientSecret
    )
      return c.json({ error: 'invalid_client' }, 401)
    const status = failing.shift()
    if (status !== undefined) return c.json({ error: 'failing' }, status as 500)
    if (form('grant_type') === 'authorization_code') {
      const code = form('code') ?? ''
      const granted = codes.get(code)
      codes.delete(code)
      if (
        granted === undefined ||
        granted.expiresAt < Date.now() ||
        form('redirect_uri') !== granted.redirectUri
      )
        return c.json({ error: 'invalid_grant' }, 400)
      return c.json(grant(granted.user, true))
    }
    if (form('grant_type') === 'refresh_token') {
      const token = form('refresh_token') ?? ''
      const held = heldIn('refresh', token)
      if (!working(held) || held === undefined || spent.has(token))
        return c.json({ error: 'invalid_grant' }, 400)
      spent.add(token)
      refreshes += 1
      return c.json(grant(held.user, false))
    }
    return c.json({ error: 'unsupported_grant_type' }, 400)
  })

  // Ten to a page at most, as most of Hevy's lists allow; its exercise templates allow 100.
  const paged = <T>(c: Context, all: readonly T[], name: string, most = 10) => {
    const page = Number(c.req.query('page') ?? '1')
    const size = Number(c.req.query('pageSize') ?? String(most))
    if (!(size >= 1 && size <= most))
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
    const refused = refusal(c, 'read-profile')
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

  app.get('/v1/exercise_templates', (c) => {
    const refused = refusal(c, 'read-exercise')
    if (refused !== undefined) return refused
    return paged(c, exerciseTemplates, 'exercise_templates', 100)
  })

  app.get('/v1/routine_folders', (c) => {
    const refused = refusal(c, 'read-routine')
    if (refused !== undefined) return refused
    return paged(
      c,
      own(folders, userOf(c) ?? '').map(withoutUser),
      'routine_folders'
    )
  })

  app.post('/v1/routine_folders', async (c) => {
    const refused = refusal(c, 'modify-routine')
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
    const refused = refusal(c, 'read-routine')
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
    const refused = refusal(c, 'modify-routine')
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
    const refused = refusal(c, 'read-routine')
    if (refused !== undefined) return refused
    const found = own(routines, userOf(c) ?? '').find(
      (each) => each.id === c.req.param('id')
    )
    if (found === undefined) return c.json({ error: 'Routine not found' }, 404)
    return c.json({ routine: withoutUser(found) })
  })

  app.put('/v1/routines/:id', async (c) => {
    const refused = refusal(c, 'modify-routine')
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
    const refused = refusal(c, 'read-workout')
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

  // For tests and the simulator: finishes a workout in `user`'s account, from a routine of its TrainWise folder, the first unless named, or from `exercises` when given.
  app.post('/_fake/hevy/workouts', async (c) => {
    const body = await c.req.json<{
      user?: string
      routineId?: string
      title?: string
      startTime?: string
      minutes?: number
      // Routine-shaped exercises to follow in place of the routine's, as for a session the Athlete planned themselves.
      exercises?: unknown[]
    }>()
    const user = body.user ?? FAKE_HEVY_USER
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
      exercises: doneAsPlanned(body.exercises ?? routine?.exercises ?? []),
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

  // For tests: the next approval connects this account, as an Athlete signed in to another one would.
  app.post('/_fake/hevy/user', async (c) => {
    nextUser = (await c.req.json<{ user: string }>()).user
    return c.json({ user: nextUser })
  })

  // For tests: takes TrainWise's access to an account away, as the Athlete removing it in Hevy would.
  app.post('/_fake/hevy/revoke', async (c) => {
    const { user } = await c.req.json<{ user?: string }>()
    revokedBefore.set(user ?? FAKE_HEVY_USER, Date.now() + 1)
    return c.json({ revoked: user ?? FAKE_HEVY_USER })
  })

  // For tests: how long the next access tokens last, so one runs out within a test; and how many refreshes were taken.
  app.post('/_fake/hevy/expires-in', async (c) => {
    accessLifetimeSeconds = (await c.req.json<{ seconds: number }>()).seconds
    return c.json({ seconds: accessLifetimeSeconds })
  })
  app.get('/_fake/hevy/refreshes', (c) => c.json({ refreshes }))

  /*
   * For tests and the simulator: sends Hevy's webhook for a saved workout to
   * `to`, signed with the client secret unless the test gives another, and
   * answers how the app answered.
   */
  app.post('/_fake/hevy/webhooks/send', async (c) => {
    const { to, workoutId, user, secret } = await c.req.json<{
      to: string
      workoutId?: string
      user?: string
      secret?: string
    }>()
    const body = JSON.stringify({
      type: 'workout.created',
      workoutId: workoutId ?? workouts.at(-1)?.id ?? crypto.randomUUID(),
      userId: user ?? FAKE_HEVY_USER,
    })
    const response = await fetch(to, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Hevy-Signature': await hevySignatureOf(
          body,
          secret ?? FAKE_HEVY_CLIENT.clientSecret
        ),
      },
      body,
    })
    return c.json({ status: response.status })
  })

  /*
   * For tests: the scopes TrainWise's OAuth app holds from now on, and the
   * status a request outside them gets, since Hevy does not document it.
   */
  app.post('/_fake/hevy/scopes', async (c) => {
    const body = await c.req.json<{ scopes: Scope[]; status?: number }>()
    scopes = new Set(body.scopes)
    outOfScope = body.status ?? 403
    return c.json({ scopes: [...scopes], status: outOfScope })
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
