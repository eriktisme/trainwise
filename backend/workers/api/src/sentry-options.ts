import type * as Sentry from '@sentry/cloudflare'

import { scrubEvent } from '@/domain/platform/sentry'

import { DATA_COPY_PATH } from './data-copy'
import type { ApiEnv } from './requests'

export const sentryOptions = (env: ApiEnv) => ({
  // Empty locally, so nothing local reaches Sentry unless a test gives it a stand-in.
  dsn: env.SENTRY_DSN,
  environment: env.ENVIRONMENT,
  beforeSend: (event: Sentry.ErrorEvent, hint: Sentry.EventHint) =>
    scrubEvent(event, hint.originalException),
  // Sentry does not take JSON for a stream, and would stop listening before a fault part-way.
  isStreamingResponse: (response: Response, request: Request) =>
    response.ok && new URL(request.url).pathname === DATA_COPY_PATH
      ? true
      : undefined,
})
