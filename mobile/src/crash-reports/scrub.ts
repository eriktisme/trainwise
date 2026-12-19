import { errorIdentity } from '@repo/contracts'
import type { Breadcrumb, ErrorEvent } from '@sentry/react-native'

/** The context that names the screen showing, by its route pattern, such as `/conversation/[id]`. */
export const SCREEN_CONTEXT = 'screen'

const screenOf = (event: ErrorEvent): string | undefined => {
  const pattern = event.contexts?.[SCREEN_CONTEXT]?.pattern
  return typeof pattern === 'string' ? pattern : undefined
}

/** A breadcrumb's category, level and time, and nothing else; the console's are dropped, since a log line can say anything. */
export const scrubBreadcrumb = ({
  category,
  level,
  timestamp,
}: Breadcrumb): Breadcrumb | null =>
  category === 'console' ? null : { category, level, timestamp }

// An allowlist, as the servers' backend/domain/platform/sentry.ts is, since an error's message or a request's URL can hold a Coach message or an ID.
export const scrubEvent = (
  event: ErrorEvent,
  hint: { readonly originalException?: unknown }
): ErrorEvent => {
  const values = event.exception?.values ?? []
  const { device, os, app } = event.contexts ?? {}
  const trace = event.contexts?.trace
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    dist: event.dist,
    sdk: event.sdk,
    // Ties the stack to the release's source maps.
    debug_meta: event.debug_meta,
    transaction: screenOf(event),
    user: event.user?.id === undefined ? undefined : { id: event.user.id },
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
            ({
              filename,
              abs_path,
              function: fn,
              module,
              lineno,
              colno,
              in_app,
              platform,
            }) => ({
              filename,
              abs_path,
              function: fn,
              module,
              lineno,
              colno,
              in_app,
              platform,
            })
          ),
        },
        value:
          index === values.length - 1 && hint.originalException !== undefined
            ? errorIdentity(hint.originalException)
            : exception.type,
      })),
    },
    contexts: {
      device: device && {
        family: device.family,
        model: device.model,
        model_id: device.model_id,
        arch: device.arch,
        simulator: device.simulator,
      },
      os: os && { name: os.name, version: os.version, build: os.build },
      app: app && {
        app_identifier: app.app_identifier,
        app_version: app.app_version,
        app_build: app.app_build,
      },
      trace: trace && {
        trace_id: trace.trace_id,
        span_id: trace.span_id,
        parent_span_id: trace.parent_span_id,
      },
    },
    breadcrumbs: event.breadcrumbs?.flatMap(
      (breadcrumb) => scrubBreadcrumb(breadcrumb) ?? []
    ),
  }
}
