import { z } from 'zod'

import type { HevyAnswer, HevyApi, HevyAuth, HevyGrant } from '../app/ask-hevy'
import { retryAfterMs } from '../domain/budget'
import type { HevyWorkoutEvent } from '../domain/hevy'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000

// Loose: only the fields TrainWise reads, so a field Hevy adds or leaves out never fails a request.
const TokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  // Only the code's exchange carries it; a refresh leaves it out.
  user_id: z.string().min(1).optional(),
})

export interface HevySettings {
  /** https://hevy.com deployed, where its OAuth endpoints are; a fake one in every test and, by default, locally. */
  readonly authUrl: string
  readonly clientId: string
  readonly clientSecret: string
}

/*
 * Hevy's OAuth endpoints, as https://developers.hevy.com/authentication
 * describes them: the code and each single-use refresh token are exchanged
 * with the client secret, form-encoded, and no PKCE.
 */
export const httpHevyAuth = (
  settings: HevySettings,
  fetcher: typeof fetch = fetch
): HevyAuth => {
  if (
    settings.authUrl === '' ||
    settings.clientId === '' ||
    settings.clientSecret === ''
  )
    throw new Error('Hevy is not configured for this Worker.')
  const token = async (form: Record<string, string>): Promise<HevyGrant> => {
    let response: Response
    try {
      response = await fetcher(`${settings.authUrl}/api/token`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          ...form,
          client_id: settings.clientId,
          client_secret: settings.clientSecret,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return { outcome: 'unavailable' }
    }
    if (response.status === 429 || response.status >= 500)
      return { outcome: 'unavailable' }
    if (!response.ok) return { outcome: 'refused' }
    const body = TokenResponse.safeParse(
      await response.json().catch(() => null)
    )
    if (!body.success) throw new UnknownShape('hevy.token', body.error)
    return {
      outcome: 'granted',
      accessToken: body.data.access_token,
      refreshToken: body.data.refresh_token,
      expiresInSeconds: body.data.expires_in,
      ...(body.data.user_id === undefined ? {} : { userId: body.data.user_id }),
    }
  }
  return {
    authorizeUrl: ({ state, redirectUri }) =>
      `${settings.authUrl}/oauth/authorize?${new URLSearchParams({
        client_id: settings.clientId,
        redirect_uri: redirectUri,
        state,
      }).toString()}`,
    exchange: ({ code, redirectUri }) =>
      token({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    refresh: (refreshToken) =>
      token({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  }
}

const Paged = z.object({ page_count: z.number().int().nonnegative() })

const Folders = Paged.extend({
  routine_folders: z.array(z.object({ id: z.number(), title: z.string() })),
})

const Folder = z.object({ id: z.number() })

const Routines = Paged.extend({
  routines: z.array(
    z.object({
      id: z.string(),
      folder_id: z.number().nullish(),
      created_at: z.string().nullish(),
    })
  ),
})

const CreatedRoutine = z.object({
  // The spec says an object; an array of one is taken too, so a looser answer never makes a second routine.
  routine: z.union([
    z.object({ id: z.string() }),
    z.array(z.object({ id: z.string() })).nonempty(),
  ]),
})

// A field in a shape Hevy's spec does not give reads as not sent, so one odd set never stops the workouts around it.
const loose = <T extends z.ZodType>(type: T) =>
  type
    .nullish()
    .catch(null)
    .transform((value) => value ?? null)

const WorkoutSet = z.object({
  type: loose(z.string()),
  weight_kg: loose(z.number()),
  reps: loose(z.number()),
  duration_seconds: loose(z.number()),
  distance_meters: loose(z.number()),
})

const WorkoutExercise = z.object({
  title: loose(z.string()),
  exercise_template_id: loose(z.string()),
  sets: z.array(WorkoutSet).catch([]),
})

const Workout = z.object({
  id: z.string(),
  title: z.string().nullish(),
  start_time: z.string().nullish(),
  end_time: z.string().nullish(),
  exercises: z.array(WorkoutExercise).nullish().catch(null),
})

const Events = Paged.extend({
  events: z.array(
    z.union([
      z.object({ type: z.literal('updated'), workout: Workout }),
      z.object({ type: z.literal('deleted'), id: z.string() }),
      // A kind of event Hevy adds later is passed over.
      z.object({ type: z.string() }).transform(() => null),
    ])
  ),
})

// Its list uses types, muscle groups and equipment its spec does not name, so each is any word.
const Templates = Paged.extend({
  exercise_templates: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string(),
      type: z.string(),
      primary_muscle_group: z.string(),
      secondary_muscle_groups: z.array(z.string()).nullish(),
      equipment: z.string().nullish(),
      is_custom: z.boolean().nullish(),
    })
  ),
})

// Hevy's public API, as https://developers.hevy.com/openapi.json describes it, with the Athlete's access token.
export const httpHevy = (
  url: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now
): HevyApi => {
  if (url === '') throw new Error('Hevy is not configured for this Worker.')
  const send = async <T>(
    accessToken: string,
    // Names the answer when it comes in an unknown shape, never by its path, which can hold an ID.
    code: string,
    path: string,
    shape: z.ZodType<T>,
    init: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown } = {}
  ): Promise<HevyAnswer<T>> => {
    let response: Response
    try {
      response = await fetcher(new URL(path, url), {
        method: init.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
          ...(init.body === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return { outcome: 'unavailable' }
    }
    if (response.status === 429)
      return {
        outcome: 'unavailable',
        retryAfterSeconds: Math.ceil(
          retryAfterMs(response.headers.get('Retry-After'), now()) / 1000
        ),
      }
    if (response.status === 401) return { outcome: 'refused' }
    if (response.status === 403) {
      const body = (await response.json().catch(() => null)) as {
        error?: unknown
      } | null
      // Free accounts hold 4 routines; any other 403 refuses this request, such as one outside the app's scopes, not the token.
      return body?.error === 'routine-limit-exceeded'
        ? { outcome: 'routine limit' }
        : { outcome: 'forbidden', status: 403 }
    }
    if (response.status === 404) return { outcome: 'missing' }
    if (!response.ok) return { outcome: 'unavailable' }
    const parsed = shape.safeParse(await response.json().catch(() => null))
    if (!parsed.success) throw new UnknownShape(code, parsed.error)
    return { outcome: 'answered', value: parsed.data }
  }
  const pageOf = (page: number) => `page=${page}&pageSize=10`
  return {
    exerciseTemplates: async (accessToken, page) => {
      // 100 is the most the spec allows, so the whole list takes a few requests.
      const answer = await send(
        accessToken,
        'hevy.exercise-templates',
        `/v1/exercise_templates?page=${page}&pageSize=100`,
        Templates
      )
      if (answer.outcome === 'missing')
        return { outcome: 'answered', value: { pageCount: 0, templates: [] } }
      return answer.outcome === 'answered'
        ? {
            outcome: 'answered',
            value: {
              pageCount: answer.value.page_count,
              templates: answer.value.exercise_templates.map((each) => ({
                id: each.id,
                title: each.title,
                type: each.type,
                primaryMuscleGroup: each.primary_muscle_group,
                secondaryMuscleGroups: each.secondary_muscle_groups ?? [],
                equipment: each.equipment ?? 'none',
                isCustom: each.is_custom ?? false,
              })),
            },
          }
        : answer
    },
    folders: async (accessToken, page) => {
      const answer = await send(
        accessToken,
        'hevy.folders',
        `/v1/routine_folders?${pageOf(page)}`,
        Folders
      )
      // Hevy answers 404 for a page past the last.
      if (answer.outcome === 'missing')
        return { outcome: 'answered', value: { pageCount: 0, folders: [] } }
      return answer.outcome === 'answered'
        ? {
            outcome: 'answered',
            value: {
              pageCount: answer.value.page_count,
              folders: answer.value.routine_folders,
            },
          }
        : answer
    },
    createFolder: async (accessToken, title) => {
      const answer = await send(
        accessToken,
        'hevy.folder',
        '/v1/routine_folders',
        Folder,
        {
          method: 'POST',
          body: { routine_folder: { title } },
        }
      )
      return answer.outcome === 'answered'
        ? { outcome: 'answered', value: { id: answer.value.id } }
        : answer
    },
    routines: async (accessToken, page) => {
      const answer = await send(
        accessToken,
        'hevy.routines',
        `/v1/routines?${pageOf(page)}`,
        Routines
      )
      if (answer.outcome === 'missing')
        return { outcome: 'answered', value: { pageCount: 0, routines: [] } }
      return answer.outcome === 'answered'
        ? {
            outcome: 'answered',
            value: {
              pageCount: answer.value.page_count,
              routines: answer.value.routines.map((routine) => ({
                id: routine.id,
                folderId: routine.folder_id ?? null,
                createdAt: routine.created_at ?? '',
              })),
            },
          }
        : answer
    },
    createRoutine: async (accessToken, folderId, routine) => {
      const answer = await send(
        accessToken,
        'hevy.routine',
        '/v1/routines',
        CreatedRoutine,
        {
          method: 'POST',
          body: { routine: { ...routine, folder_id: folderId } },
        }
      )
      if (answer.outcome !== 'answered') return answer
      const created = answer.value.routine
      const id = Array.isArray(created) ? created[0]?.id : created.id
      if (id === undefined)
        throw new Error('Hevy made a routine without an ID.')
      return { outcome: 'answered', value: { id } }
    },
    updateRoutine: async (accessToken, routineId, folderId, routine) => {
      const answer = await send(
        accessToken,
        'hevy.routine-update',
        `/v1/routines/${encodeURIComponent(routineId)}`,
        z.unknown(),
        {
          method: 'PUT',
          body: { routine: { ...routine, folder_id: folderId } },
        }
      )
      return answer.outcome === 'answered'
        ? { outcome: 'answered', value: null }
        : answer
    },
    workoutEvents: async (accessToken, since, page) => {
      const answer = await send(
        accessToken,
        'hevy.workout-events',
        `/v1/workouts/events?${pageOf(page)}&since=${encodeURIComponent(since)}`,
        Events
      )
      if (answer.outcome === 'missing')
        return { outcome: 'answered', value: { pageCount: 0, events: [] } }
      return answer.outcome === 'answered'
        ? {
            outcome: 'answered',
            value: {
              pageCount: answer.value.page_count,
              events: answer.value.events.flatMap((event): HevyWorkoutEvent[] =>
                event === null
                  ? []
                  : event.type === 'updated'
                    ? [
                        {
                          type: 'updated' as const,
                          workout: {
                            id: event.workout.id,
                            title: event.workout.title ?? null,
                            start_time: event.workout.start_time ?? null,
                            end_time: event.workout.end_time ?? null,
                            exercises: event.workout.exercises ?? [],
                          },
                        },
                      ]
                    : [{ type: 'deleted' as const, id: event.id }]
              ),
            },
          }
        : answer
    },
  }
}
