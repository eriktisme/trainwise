import type { ProviderActivity } from '@/domain/contexts/training'
import { httpIntervals } from '@/domain/contexts/providers/adapters/intervals'
import { httpIntervalsActivities } from '@/domain/contexts/providers/adapters/intervals-activities'
import { webCryptoSecrets } from '@/domain/contexts/providers/adapters/secrets'
import {
  type ImportPorts,
  runImport,
  type Steps,
} from '@/domain/contexts/providers/app/import'
import {
  type BudgetState,
  EMPTY_BUDGET,
  pause,
  reserve,
} from '@/domain/contexts/providers/domain/budget'
import type { StoredConnection } from '@/domain/contexts/providers/domain/connection'
import type { Import } from '@/domain/contexts/providers/domain/import'
import {
  FAKE_ATHLETE,
  FAKE_CLIENT,
  fakeIntervals,
} from '@/tests/fake-intervals/app'
import { approveAt, inMemory } from '@/tests/intervals'

const FAKE_URL = 'https://intervals.example'
const KEY = 'ab'.repeat(32)
const REDIRECT = 'https://api.example/providers/intervals/return'
export const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'

/** A token the fake Intervals.icu handed out, through its consent page, as connecting gets one. */
const issuedToken = async (
  fetcher: ReturnType<typeof inMemory>
): Promise<string> => {
  const secrets = await webCryptoSecrets(KEY)
  const api = httpIntervals({ url: FAKE_URL, ...FAKE_CLIENT }, fetcher)
  const verifier = secrets.newVerifier()
  const back = await approveAt(
    api.authorizeUrl({
      state: 'state',
      challenge: await secrets.challengeOf(verifier),
      redirectUri: REDIRECT,
      scope: 'ACTIVITY:READ',
    }),
    fetcher
  )
  const exchange = await api.exchange({
    code: back.searchParams.get('code') ?? '',
    verifier,
    redirectUri: REDIRECT,
  })
  if (exchange.outcome !== 'granted') throw new Error('The fake refused.')
  return exchange.accessToken
}

/**
 * Runs each step as Cloudflare Workflows does: once it succeeds its result is
 * kept and never run again, and a step that throws is tried again on its own.
 */
const workflowSteps = (retries: number) => {
  const done = new Map<string, unknown>()
  /** Steps whose first success is lost before the Workflow keeps it, so they run again, as after a crash. */
  const lose = new Set<string>()
  const tries: string[] = []
  const sleeps: number[] = []
  const steps: Steps = {
    do: async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      if (done.has(name)) return done.get(name) as T
      for (let attempt = 0; ; attempt += 1) {
        tries.push(name)
        try {
          // Kept as JSON, as a Workflow keeps it, so a result that is not plain data shows.
          const result = JSON.parse(JSON.stringify((await work()) ?? null)) as T
          if (lose.delete(name)) throw new Error(`Lost the result of ${name}.`)
          done.set(name, result)
          return result
        } catch (error) {
          if (attempt >= retries) throw error
        }
      }
    },
    sleep: async (_name, ms) => {
      sleeps.push(ms)
    },
  }
  return { steps, done, tries, sleeps, lose }
}

/** The Import for one Athlete, against the fake Intervals.icu in memory and an in-memory store. */
export const importHarness = async ({ retries = 3 } = {}) => {
  const intervals = fakeIntervals()
  const fetcher = inMemory(intervals)
  const secrets = await webCryptoSecrets(KEY)
  const token = await issuedToken(fetcher)
  const clock = new Date('2027-01-12T18:00:00Z')
  const connectedAt = new Date('2027-01-12T17:59:00Z')
  const held: { connection: StoredConnection | undefined } = {
    connection: {
      provider: 'intervals.icu',
      providerAthleteId: FAKE_ATHLETE.id,
      scope: 'ACTIVITY:READ',
      sealedAccessToken: await secrets.sealToken(token, ATHLETE),
      connectedAt,
      lostAt: null,
    },
  }
  const progress: { current: Import | undefined } = {
    current: {
      provider: 'intervals.icu',
      connectedAt,
      status: 'running',
      activities: 0,
      pages: 0,
      advancedAt: connectedAt,
      finishedAt: null,
    },
  }
  const stored = new Map<string, ProviderActivity>()
  const budget: { state: BudgetState; reserved: number[] } = {
    state: EMPTY_BUDGET,
    reserved: [],
  }
  const pausedUntil: number[] = []
  const workflow = workflowSteps(retries)
  const failing: { record?: (list: readonly ProviderActivity[]) => Error } = {}

  const ports: ImportPorts = {
    steps: workflow.steps,
    budget: {
      reserve: async () => {
        const reserved = reserve(budget.state, clock.getTime())
        budget.state = reserved.state
        budget.reserved.push(reserved.at)
        return reserved.at
      },
      pauseUntil: async (at) => {
        pausedUntil.push(at)
        budget.state = pause(budget.state, at)
      },
    },
    intervals: httpIntervalsActivities(FAKE_URL, fetcher, () =>
      clock.getTime()
    ),
    secrets,
    asAthlete: async (work) =>
      work({
        athleteId: ATHLETE,
        holdConnection: async () => held.connection,
        markLost: async (lostConnectedAt, at) => {
          if (
            held.connection?.connectedAt.getTime() === lostConnectedAt.getTime()
          )
            held.connection = { ...held.connection, lostAt: at }
        },
        imports: {
          find: async () => progress.current,
          start: async () => {},
          advance: async ({ page, by, finishedAt }) => {
            if (progress.current === undefined) return
            progress.current = {
              ...progress.current,
              activities: progress.current.activities + by,
              pages: page,
              advancedAt: clock,
              ...(finishedAt === null ? {} : { status: 'done', finishedAt }),
            }
          },
          fail: async (at) => {
            if (progress.current === undefined) return
            progress.current = {
              ...progress.current,
              status: 'failed',
              finishedAt: at,
            }
          },
        },
        record: async (_account, activities) => {
          if (failing.record !== undefined) throw failing.record(activities)
          let added = 0
          for (const activity of activities)
            if (!stored.has(activity.providerActivityId)) {
              stored.set(activity.providerActivityId, activity)
              added += 1
            }
          return added
        },
      }),
    now: () => clock,
  }

  const fake = async (path: string, body?: unknown) =>
    (
      await fetcher(`${FAKE_URL}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
      })
    ).json()

  // As the Athlete removing TrainWise at Intervals.icu does to its token.
  const fakeDelete = (path: string, bearer: string) =>
    fetcher(`${FAKE_URL}${path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearer}` },
    })

  return {
    ports,
    run: () => runImport(ports, connectedAt),
    fakeDelete,
    token,
    held,
    progress,
    stored,
    budget,
    pausedUntil,
    workflow,
    failing,
    clock,
    fake,
    /** The `newest` of every request for a page, in order, with how it was answered. */
    pagesAsked: async () =>
      (
        (await fake('/_fake/activities/requests')) as {
          listed: { newest: string | null; status: number }[]
        }
      ).listed,
  }
}
