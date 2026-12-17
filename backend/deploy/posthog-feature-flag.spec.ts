import * as Effect from 'effect/Effect'
import * as Redacted from 'effect/Redacted'
import { describe, expect, it } from 'vitest'

import { featureFlagProvider } from './posthog-feature-flag'

interface FakeFlag {
  id: number
  key: string
  name: string
  active: boolean
  filters: unknown
  deleted: boolean
}

const BASE = '/api/projects/7/feature_flags/'

// PostHog's feature flag API as far as the provider uses it, which lists only live flags.
const fakePostHog = (seed: Omit<FakeFlag, 'id'>[] = []) => {
  const flags = seed.map((flag, index) => ({ ...flag, id: index + 1 }))
  const writes: string[] = []
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (request.headers.get('Authorization') !== 'Bearer phx_flags')
      return answer(401)
    const id = Number(url.pathname.slice(BASE.length).replace('/', ''))
    const flag = flags.find((each) => each.id === id)
    if (request.method !== 'GET')
      writes.push(`${request.method} ${url.pathname}`)
    if (request.method === 'GET' && url.pathname === BASE)
      return answer(200, {
        next: null,
        results: flags.filter(
          (each) => !each.deleted && each.key === url.searchParams.get('key')
        ),
      })
    if (request.method === 'POST' && url.pathname === BASE) {
      const body = (await request.json()) as Omit<FakeFlag, 'id' | 'deleted'>
      if (flags.some((each) => !each.deleted && each.key === body.key))
        return answer(400, {
          detail: 'There is already a feature flag with this key.',
        })
      const created = { ...body, id: flags.length + 1, deleted: false }
      flags.push(created)
      return answer(201, created)
    }
    if (flag === undefined) return answer(404)
    if (request.method === 'PATCH')
      Object.assign(flag, (await request.json()) as Partial<FakeFlag>)
    return answer(200, flag)
  }
  return { flags, writes, fetcher }
}

const providerFor = (posthog: ReturnType<typeof fakePostHog>) =>
  featureFlagProvider(
    {
      apiUrl: 'https://posthog.test',
      projectId: '7',
      personalApiKey: Redacted.make('phx_flags'),
    },
    posthog.fetcher
  )

const BESTS = { key: 'progress-bests', name: 'The Bests section of Progress' }

describe('a PostHog feature flag the deploy makes', () => {
  it('is made off for everyone, and a second deploy changes nothing', async () => {
    const posthog = fakePostHog()
    const provider = providerFor(posthog)

    const output = await Effect.runPromise(
      provider.reconcile({ news: BESTS, output: undefined })
    )
    await Effect.runPromise(provider.reconcile({ news: BESTS, output }))

    expect(posthog.flags).toEqual([
      {
        id: output.flagId,
        ...BESTS,
        active: true,
        filters: { groups: [{ properties: [], rollout_percentage: 0 }] },
        deleted: false,
      },
    ])
    expect(posthog.writes).toHaveLength(1)
  })

  it('takes over a flag made by hand by its key, keeping its rollout', async () => {
    const rolledOut = { groups: [{ properties: [], rollout_percentage: 100 }] }
    const posthog = fakePostHog([
      {
        ...BESTS,
        name: 'Bests',
        active: true,
        filters: rolledOut,
        deleted: false,
      },
    ])
    const provider = providerFor(posthog)

    const found = await Effect.runPromise(
      provider.read({ olds: BESTS, output: undefined })
    )
    const output = await Effect.runPromise(
      provider.reconcile({ news: BESTS, output: found })
    )

    expect(output).toEqual({ flagId: 1, key: BESTS.key })
    expect(posthog.flags[0]?.filters).toEqual(rolledOut)
    expect(posthog.writes).toEqual([])
  })

  it('is soft-deleted once it leaves the list, and deleting it again changes nothing', async () => {
    const posthog = fakePostHog()
    const provider = providerFor(posthog)
    const output = await Effect.runPromise(
      provider.reconcile({ news: BESTS, output: undefined })
    )

    await Effect.runPromise(provider.delete({ output }))
    await Effect.runPromise(provider.delete({ output }))

    expect(posthog.flags[0]?.deleted).toBe(true)
    expect(posthog.writes).toEqual([
      `POST ${BASE}`,
      `PATCH ${BASE}${output.flagId}/`,
    ])
    expect(
      await Effect.runPromise(provider.read({ olds: BESTS, output }))
    ).toBeUndefined()
  })

  it('fails the deploy, naming the status, when PostHog refuses the key', async () => {
    const posthog = fakePostHog()
    const provider = featureFlagProvider(
      {
        apiUrl: 'https://posthog.test',
        projectId: '7',
        personalApiKey: Redacted.make('phx_revoked'),
      },
      posthog.fetcher
    )

    await expect(
      Effect.runPromise(provider.reconcile({ news: BESTS, output: undefined }))
    ).rejects.toThrow(/401/)
  })
})
