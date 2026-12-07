import type { ErrorEvent } from '@sentry/cloudflare'

import { errorIdentity } from './log'

/** The context the API sets on an error report, naming its route pattern. */
export const ROUTE_CONTEXT = 'route'

const KEPT_CONTEXTS = new Set(['trace', 'runtime', 'cloud_resource'])

const routeOf = (event: ErrorEvent): string | undefined => {
  const pattern = event.contexts?.[ROUTE_CONTEXT]?.pattern
  return typeof pattern === 'string' ? pattern : undefined
}

/**
 * What an error report may carry to Sentry: only the fields listed here, and
 * of an error, its class and code, as a log line does.
 */
export const scrubEvent = (
  event: ErrorEvent,
  original: unknown
): ErrorEvent => {
  const values = event.exception?.values ?? []
  const route = routeOf(event)
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    sdk: event.sdk,
    transaction: route,
    exception: {
      // Sentry lists an error's causes first and the error itself last.
      values: values.map((exception, index) => ({
        type: exception.type,
        mechanism: exception.mechanism && {
          type: exception.mechanism.type,
          handled: exception.mechanism.handled,
        },
        stacktrace: exception.stacktrace && {
          frames: exception.stacktrace.frames?.map((frame) => ({
            ...frame,
            vars: undefined,
          })),
        },
        value:
          index === values.length - 1
            ? errorIdentity(original)
            : exception.type,
      })),
    },
    contexts: Object.fromEntries(
      Object.entries(event.contexts ?? {}).filter(([key]) =>
        KEPT_CONTEXTS.has(key)
      )
    ),
    request: { method: event.request?.method, url: route },
    breadcrumbs: event.breadcrumbs?.map(({ category, level, timestamp }) => ({
      category,
      level,
      timestamp,
    })),
  }
}
