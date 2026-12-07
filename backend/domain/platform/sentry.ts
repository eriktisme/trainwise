import type { ErrorEvent } from '@sentry/cloudflare'

import { errorIdentity } from './log'

// What a Worker's event may keep of its contexts: where and how it ran.
const KEPT_CONTEXTS = new Set(['trace', 'runtime', 'cloud_resource'])

const withoutQuery = (url: string | undefined): string | undefined =>
  url?.split('?')[0]

/*
 * What an error report may carry to Sentry, held to the rule a log line keeps:
 * an error's class and code, never its message. A database error's message
 * holds the SQL and its parameters, such as a Clerk user ID or an Athlete's
 * ID, and its cause's detail can quote a row. So every exception keeps only
 * its type, the outermost names the whole chain by `errorIdentity`, and
 * anything else that could hold an error's properties or a request's body or
 * headers is dropped.
 */
export const scrubEvent = (
  event: ErrorEvent,
  original: unknown
): ErrorEvent => {
  const values = event.exception?.values ?? []
  const last = values.length - 1
  return {
    ...event,
    message: undefined,
    extra: undefined,
    exception:
      event.exception === undefined
        ? undefined
        : {
            ...event.exception,
            // Sentry lists an error's causes first and the error itself last.
            values: values.map((exception, index) => ({
              ...exception,
              value: index === last ? errorIdentity(original) : exception.type,
            })),
          },
    contexts:
      event.contexts === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(event.contexts).filter(([key]) =>
              KEPT_CONTEXTS.has(key)
            )
          ),
    request:
      event.request === undefined
        ? undefined
        : {
            method: event.request.method,
            url: withoutQuery(event.request.url),
          },
  }
}
