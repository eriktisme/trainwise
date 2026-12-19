import type { ErrorEvent } from '@sentry/cloudflare'

import { errorIdentity } from '@repo/contracts'

export const ROUTE_CONTEXT = 'route'

const routeOf = (event: ErrorEvent): string | undefined => {
  const pattern = event.contexts?.[ROUTE_CONTEXT]?.pattern
  return typeof pattern === 'string' ? pattern : undefined
}

// An allowlist, since a database error's message holds its SQL and parameters.
export const scrubEvent = (
  event: ErrorEvent,
  original: unknown
): ErrorEvent => {
  const values = event.exception?.values ?? []
  const route = routeOf(event)
  const trace = event.contexts?.trace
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
          frames: exception.stacktrace.frames?.map(
            ({ filename, function: fn, lineno, colno, in_app, module }) => ({
              filename,
              function: fn,
              lineno,
              colno,
              in_app,
              module,
            })
          ),
        },
        value:
          index === values.length - 1
            ? errorIdentity(original)
            : exception.type,
      })),
    },
    contexts: {
      runtime: event.contexts?.runtime,
      cloud_resource: event.contexts?.cloud_resource,
      trace: trace && {
        trace_id: trace.trace_id,
        span_id: trace.span_id,
        parent_span_id: trace.parent_span_id,
      },
    },
    request: { method: event.request?.method, url: route },
    breadcrumbs: event.breadcrumbs?.map(({ category, level, timestamp }) => ({
      category,
      level,
      timestamp,
    })),
  }
}
