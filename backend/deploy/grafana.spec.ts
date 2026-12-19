import * as ConfigProvider from 'effect/ConfigProvider'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as Redacted from 'effect/Redacted'
import { describe, expect, it } from 'vitest'

import {
  apiObservability,
  grafanaDestinations,
  jobsObservability,
} from './grafana'

const STACK = {
  GRAFANA_OTLP_ENDPOINT: 'https://otlp-gateway-prod-eu-west-2.grafana.net/otlp',
  GRAFANA_INSTANCE_ID: '123456',
  GRAFANA_OTLP_TOKEN: 'glc_write',
}

const destinationsFrom = (env: Record<string, string>) =>
  Effect.runPromiseExit(
    grafanaDestinations.pipe(
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))
    )
  )

describe("the deploy's Grafana export", () => {
  it('fails without the endpoint or the token, as a deploy without Sentry does', async () => {
    const { GRAFANA_OTLP_TOKEN: _token, ...noToken } = STACK
    const { GRAFANA_OTLP_ENDPOINT: _endpoint, ...noEndpoint } = STACK

    expect(Exit.isFailure(await destinationsFrom(noToken))).toBe(true)
    expect(Exit.isFailure(await destinationsFrom(noEndpoint))).toBe(true)
    expect(
      Exit.isFailure(
        await destinationsFrom({ ...STACK, GRAFANA_OTLP_TOKEN: '' })
      )
    ).toBe(true)
  })

  it("sends each dataset to its own OTLP path, signed in with the stack's instance and token", async () => {
    const exit = await destinationsFrom({
      ...STACK,
      GRAFANA_OTLP_ENDPOINT: `${STACK.GRAFANA_OTLP_ENDPOINT}/`,
    })
    if (!Exit.isSuccess(exit)) throw new Error('The destinations failed.')
    const { logs, traces } = exit.value

    expect([logs.url, logs.logpushDataset]).toEqual([
      'https://otlp-gateway-prod-eu-west-2.grafana.net/otlp/v1/logs',
      'opentelemetry-logs',
    ])
    expect([traces.url, traces.logpushDataset]).toEqual([
      'https://otlp-gateway-prod-eu-west-2.grafana.net/otlp/v1/traces',
      'opentelemetry-traces',
    ])
    expect(JSON.stringify([logs, traces])).not.toContain(
      btoa('123456:glc_write')
    )
    expect(Redacted.value(logs.headers.Authorization)).toBe(
      `Basic ${btoa('123456:glc_write')}`
    )
  })

  it("exports the API's own log lines only, and the jobs Worker's logs and traces, with no query string", () => {
    const to = { logs: ['logs'], traces: ['traces'] }
    const api = apiObservability(to)
    const jobs = jobsObservability(to)

    // An API invocation log carries the caller's IP address, and its first span their city.
    expect(api.logs).toMatchObject({
      invocationLogs: false,
      destinations: ['logs'],
    })
    expect(api.traces).not.toHaveProperty('destinations')
    expect(jobs.logs.destinations).toEqual(['logs'])
    expect(jobs.traces.destinations).toEqual(['traces'])
    for (const worker of [api, jobs]) {
      expect(worker.redactQueryString).toBe(true)
      expect([worker.logs.persist, worker.traces.persist]).toEqual([true, true])
    }
  })
})
