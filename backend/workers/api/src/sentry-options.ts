import type * as Sentry from '@sentry/cloudflare'

import { scrubEvent } from '@/domain/platform/sentry'

import type { ApiEnv } from './requests'

export const sentryOptions = (env: ApiEnv) => ({
  // Empty locally, so nothing local reaches Sentry unless a test gives it a stand-in.
  dsn: env.SENTRY_DSN,
  environment: env.ENVIRONMENT,
  beforeSend: (event: Sentry.ErrorEvent, hint: Sentry.EventHint) =>
    scrubEvent(event, hint.originalException),
})
