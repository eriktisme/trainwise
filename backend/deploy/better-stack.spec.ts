import * as ConfigProvider from 'effect/ConfigProvider'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as Redacted from 'effect/Redacted'
import { describe, expect, it } from 'vitest'

import {
  heartbeatProvider,
  monitorProvider,
  requireBetterStackToken,
  statusPageProvider,
} from './better-stack'

const API = 'https://incidents.betterstack.test'

type Stored = Record<string, unknown>

// Better Stack's Uptime API as far as the providers use it, two to a page so the next link is followed.
const fakeBetterStack = () => {
  const collections = new Map<string, Map<string, Stored>>()
  let made = 0
  const at = (path: string) => {
    const found = collections.get(path) ?? new Map<string, Stored>()
    collections.set(path, found)
    return found
  }
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    if (request.headers.get('Authorization') !== 'Bearer uptime_deploy')
      return answer(401)
    const url = new URL(request.url)
    const item = /^(.+)\/(\d+)$/.exec(url.pathname)
    const collection = item?.[1] ?? url.pathname
    const id = item?.[2]
    const objects = at(collection)
    const body = (request.body ? await request.json() : {}) as Stored
    const one = (key: string) => ({
      data: { id: key, attributes: objects.get(key) },
    })
    if (id === undefined && request.method === 'GET') {
      const name =
        url.searchParams.get('name') ??
        url.searchParams.get('pronounceable_name') ??
        ''
      const all = [...objects].filter(([, stored]) =>
        JSON.stringify([stored.name, stored.pronounceable_name]).includes(name)
      )
      const page = Number(url.searchParams.get('page') ?? '1')
      const next = new URL(url)
      next.searchParams.set('page', String(page + 1))
      return answer(200, {
        data: all
          .slice((page - 1) * 2, page * 2)
          .map(([key, attributes]) => ({ id: key, attributes })),
        pagination: { next: all.length > page * 2 ? next.href : null },
      })
    }
    if (id === undefined) {
      const key = String((made += 1))
      // A heartbeat's own address; a monitor's is the one it was given.
      objects.set(key, { url: `${API}/api/v1/heartbeat/hb${key}`, ...body })
      return answer(201, one(key))
    }
    if (!objects.has(id)) return answer(404)
    if (request.method === 'DELETE') {
      objects.delete(id)
      return answer(204)
    }
    objects.set(id, { ...objects.get(id), ...body })
    return answer(200, one(id))
  }
  return { at, fetcher }
}

const SETTINGS = { apiUrl: API, token: Redacted.make('uptime_deploy') }

const run = Effect.runPromise

const API_MONITOR = {
  name: 'TrainWise API',
  url: 'https://api.trainwise.dev/health',
  checkFrequency: 600,
}

describe("the deploy's Better Stack", () => {
  it('fails a prod deploy without the API token, and needs none in another stage', async () => {
    const fails = async (stage: string, env: Record<string, string>) =>
      Exit.isFailure(
        await Effect.runPromiseExit(
          requireBetterStackToken(stage).pipe(
            Effect.provide(
              ConfigProvider.layer(ConfigProvider.fromEnv({ env }))
            )
          )
        )
      )

    expect([
      await fails('prod', {}),
      await fails('prod', { BETTER_STACK_API_TOKEN: '' }),
      await fails('prod', { BETTER_STACK_API_TOKEN: 'uptime_deploy' }),
      await fails('dev', {}),
    ]).toEqual([true, true, false, false])
  })

  it('makes a monitor emailing the owner at its frequency, changes it in place, takes it over by name, and deletes it', async () => {
    const betterStack = fakeBetterStack()
    const provider = monitorProvider(SETTINGS, betterStack.fetcher)
    const monitors = betterStack.at('/api/v6/monitors')

    const made = await run(
      provider.reconcile({ news: API_MONITOR, output: undefined })
    )
    const moved = { ...API_MONITOR, url: 'https://api.trainwise.dev/healthz' }
    const changed = await run(provider.reconcile({ news: moved, output: made }))
    const lostState = await run(
      provider.read({ olds: moved, output: undefined })
    )

    expect(made).toMatchObject({ checkFrequency: 600, email: true })
    expect(changed).toEqual({ ...made, url: moved.url })
    expect(lostState).toEqual(changed)
    expect(monitors.size).toBe(1)

    await run(provider.delete({ output: changed }))
    expect(monitors.size).toBe(0)
  })

  it('makes a heartbeat whose address is a secret, keeps the address when its grace changes, and deletes it', async () => {
    const betterStack = fakeBetterStack()
    const provider = heartbeatProvider(SETTINGS, betterStack.fetcher)
    const nightly = {
      name: 'TrainWise nightly run',
      period: 86_400,
      grace: 10_800,
    }

    const made = await run(
      provider.reconcile({ news: nightly, output: undefined })
    )
    const changed = await run(
      provider.reconcile({ news: { ...nightly, grace: 3_600 }, output: made })
    )

    expect(Redacted.value(made.url)).toMatch(/\/api\/v1\/heartbeat\//)
    expect(changed).toMatchObject({
      heartbeatId: made.heartbeatId,
      grace: 3_600,
    })
    expect(Redacted.value(changed.url)).toBe(Redacted.value(made.url))

    await run(provider.delete({ output: changed }))
    expect(betterStack.at('/api/v5/heartbeats').size).toBe(0)
  })

  it('makes the status page with its parts in order, puts back what was changed by hand, and deletes it', async () => {
    const betterStack = fakeBetterStack()
    const provider = statusPageProvider(SETTINGS, betterStack.fetcher)
    const page = {
      companyName: 'TrainWise',
      companyUrl: 'https://trainwise.dev',
      subdomain: 'trainwise',
      customDomain: 'status.trainwise.dev',
      timezone: 'UTC',
      parts: [
        { name: 'API', type: 'Monitor', id: '1' },
        { name: 'Sync', type: 'Heartbeat', id: '2' },
        { name: 'Nightly run', type: 'Heartbeat', id: '3' },
      ],
    } as const

    const made = await run(
      provider.reconcile({ news: page, output: undefined })
    )
    const parts = betterStack.at(
      `/api/v6/status-pages/${made.statusPageId}/resources`
    )
    for (const [id, part] of parts)
      if (part.public_name === 'Sync')
        parts.set(id, { ...part, public_name: 'Syncing' })
    parts.set('99', {
      public_name: 'Added by hand',
      resource_type: 'ManuallyTrackedItem',
      resource_id: null,
      position: 3,
    })
    const drifted = await run(provider.read({ olds: page, output: made }))
    const repaired = await run(
      provider.reconcile({ news: page, output: drifted })
    )

    expect(made).toMatchObject({
      customDomain: 'status.trainwise.dev',
      parts: page.parts,
    })
    expect(drifted).not.toEqual(made)
    expect(repaired).toEqual(made)

    await run(provider.delete({ output: repaired }))
    expect(betterStack.at('/api/v8/status-pages').size).toBe(0)
  })
})
