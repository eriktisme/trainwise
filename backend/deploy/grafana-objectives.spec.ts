import * as ConfigProvider from 'effect/ConfigProvider'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as Redacted from 'effect/Redacted'
import { describe, expect, it } from 'vitest'

import {
  grafanaObjectivesProvider,
  grafanaSettings,
} from './grafana-objectives'
import { grafanaObjectives, OBJECTIVES } from './objectives'

const SLO_API = '/api/plugins/grafana-slo-app/resources/v1/slo'

// Grafana's API as far as the provider uses it, keeping each object at the path it is read from.
const fakeGrafana = () => {
  const objects = new Map<string, unknown>([
    ['/api/datasources/uid/grafanacloud-logs', {}],
    ['/api/datasources/uid/grafanacloud-prom', {}],
  ])
  const contactPoints: { uid: string; name: string }[] = []
  let made = 0
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    if (request.headers.get('Authorization') !== 'Bearer glsa_deploy')
      return answer(401)
    const { pathname } = new URL(request.url)
    const body =
      request.method === 'GET' || request.method === 'DELETE'
        ? undefined
        : ((await request.json()) as Record<string, unknown>)
    if (pathname === '/api/v1/provisioning/contact-points') {
      if (request.method === 'GET') return answer(200, contactPoints)
      const point = { ...body, uid: `cp${(made += 1)}` } as never
      contactPoints.push(point)
      return answer(202, point)
    }
    if (pathname.startsWith('/api/v1/provisioning/contact-points/')) {
      const at = contactPoints.findIndex(({ uid }) =>
        pathname.endsWith(`/${uid}`)
      )
      contactPoints[at] = body as never
      return answer(202, body)
    }
    if (request.method === 'POST' && pathname === SLO_API) {
      const uuid = `slo${(made += 1)}`
      objects.set(`${SLO_API}/${uuid}`, { ...body, uuid })
      return answer(202, { uuid })
    }
    if (request.method === 'GET' && pathname === SLO_API)
      return answer(200, {
        slos: [...objects]
          .filter(([path]) => path.startsWith(`${SLO_API}/`))
          .map(([, slo]) => slo),
      })
    if (request.method === 'POST' && pathname === '/api/folders') {
      objects.set(`/api/folders/${String(body?.uid)}`, body)
      return answer(200, body)
    }
    if (request.method === 'POST' && pathname === '/api/dashboards/db') {
      const { uid } = (body as { dashboard: { uid: string } }).dashboard
      objects.set(`/api/dashboards/uid/${uid}`, body)
      return answer(200, {})
    }
    if (request.method === 'GET') {
      const found = objects.get(pathname)
      return found === undefined ? answer(404) : answer(200, found)
    }
    if (request.method === 'DELETE') objects.delete(pathname)
    else objects.set(pathname, body)
    return answer(202, {})
  }
  return { objects, contactPoints, fetcher }
}

const SETTINGS = {
  url: 'https://trainwise.grafana.test',
  token: Redacted.make('glsa_deploy'),
  alertEmail: 'owner@trainwise.test',
}

const settingsFrom = (env: Record<string, string>) =>
  Effect.runPromiseExit(
    grafanaSettings.pipe(
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))
    )
  )

describe("the deploy's service level objectives in Grafana", () => {
  it('fail the deploy without the API token', async () => {
    const env = {
      GRAFANA_URL: SETTINGS.url,
      GRAFANA_ALERT_EMAIL: SETTINGS.alertEmail,
    }

    expect(Exit.isFailure(await settingsFrom(env))).toBe(true)
    expect(
      Exit.isFailure(await settingsFrom({ ...env, GRAFANA_API_TOKEN: '' }))
    ).toBe(true)
    expect(
      Exit.isSuccess(
        await settingsFrom({ ...env, GRAFANA_API_TOKEN: 'glsa_deploy' })
      )
    ).toBe(true)
  })

  it('are made in shadow: an SLO each, the rules with every alert paused, and the whole policy emailing the owner', async () => {
    const grafana = fakeGrafana()
    const provider = grafanaObjectivesProvider(SETTINGS, grafana.fetcher)
    const news = grafanaObjectives()

    const first = await Effect.runPromise(
      provider.reconcile({ news, output: undefined })
    )
    const again = await Effect.runPromise(
      provider.reconcile({ news, output: first })
    )

    expect(Object.keys(first.sloUuids)).toEqual(OBJECTIVES.map(({ id }) => id))
    expect(again).toEqual(first)
    expect(grafana.contactPoints).toEqual([
      expect.objectContaining({
        settings: { addresses: SETTINGS.alertEmail },
      }),
    ])
    expect(first.policy).toMatchObject({ receiver: 'TrainWise owner' })
    const alerts = news.ruleGroups
      .flatMap(({ title }) => {
        const group = grafana.objects.get(
          `/api/v1/provisioning/folder/trainwise-objectives/rule-groups/${title}`
        ) as { rules: { record?: unknown; isPaused?: boolean }[] }
        return group.rules
      })
      .filter((rule) => rule.record === undefined)
    expect(alerts).toHaveLength(2 * OBJECTIVES.length)
    expect(alerts.every((rule) => rule.isPaused === true)).toBe(true)
  })

  it('shows a notification policy changed by hand as drift, for the next deploy to put back', async () => {
    const grafana = fakeGrafana()
    const provider = grafanaObjectivesProvider(SETTINGS, grafana.fetcher)
    const output = await Effect.runPromise(
      provider.reconcile({ news: grafanaObjectives(), output: undefined })
    )

    grafana.objects.set('/api/v1/provisioning/policies', {
      receiver: 'grafana-default-email',
    })

    expect(await Effect.runPromise(provider.read({ output }))).not.toEqual(
      output
    )
  })
})
