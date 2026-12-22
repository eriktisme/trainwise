import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Redacted from 'effect/Redacted'

type Dataset = 'opentelemetry-logs' | 'opentelemetry-traces'

interface Destination {
  readonly url: string
  readonly headers: { readonly Authorization: Redacted.Redacted }
  readonly logpushDataset: Dataset
}

/**
 * Where the Workers' logs and traces go: one destination per dataset at the Grafana Cloud stack's OTLP gateway.
 * Required, so a deploy without them fails rather than leaving the alerts that read them with nothing.
 */
export const grafanaDestinations = Effect.gen(function* () {
  const endpoint = yield* Config.URL('GRAFANA_OTLP_ENDPOINT')
  const instanceId = yield* Config.NonEmptyString('GRAFANA_INSTANCE_ID')
  const token = yield* Config.NonEmptyString('GRAFANA_OTLP_TOKEN')
  // Grafana's gateway takes Basic authentication: the stack's instance ID, with a token that may write telemetry.
  const authorization = Redacted.make(`Basic ${btoa(`${instanceId}:${token}`)}`)
  const at = (path: string, logpushDataset: Dataset): Destination => ({
    url: `${endpoint.href.replace(/\/$/, '')}${path}`,
    headers: { Authorization: authorization },
    logpushDataset,
  })
  return {
    logs: at('/v1/logs', 'opentelemetry-logs'),
    traces: at('/v1/traces', 'opentelemetry-traces'),
  }
})

interface Exports<Slug> {
  readonly logs: readonly Slug[]
  readonly traces: readonly Slug[]
}

/*
 * Cloudflare exports what it records as it is, and cannot drop a field first.
 * So query strings are cut from every URL, which takes an OAuth return's code and state, and a subrequest's parameters.
 * Every Worker keeps persisting in Cloudflare too, so its dashboard still shows the last few days.
 */
const shared = { enabled: true, redactQueryString: true }

/**
 * The API is the one Worker a person's phone calls. Its invocation log would carry the request's headers,
 * with the IP address, so it records none, and its own log lines say what each request did.
 * Its traces are exported: their first span carries the phone's user agent and the city, timezone and country
 * Cloudflare places the request in, which the privacy page tells athletes.
 */
export const apiObservability = <Slug>(to: Exports<Slug>) => ({
  ...shared,
  logs: {
    enabled: true,
    invocationLogs: false,
    persist: true,
    destinations: [...to.logs],
  },
  traces: { enabled: true, persist: true, destinations: [...to.traces] },
})

/**
 * The jobs Worker is woken by Cron Triggers, queues, Workflows and the API's calls, never by a person's request,
 * and the console's API only by the console's calls, which carry no request of the operator's,
 * so their invocation logs and traces carry IDs and timings, and both are exported.
 */
export const jobsObservability = <Slug>(to: Exports<Slug>) => ({
  ...shared,
  logs: {
    enabled: true,
    invocationLogs: true,
    persist: true,
    destinations: [...to.logs],
  },
  traces: { enabled: true, persist: true, destinations: [...to.traces] },
})
