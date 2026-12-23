import { errorIdentity } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { WorkerEntrypoint } from 'cloudflare:workers'

import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'
import { joinWaitlist, type WaitlistJoin } from '@/domain/platform/waitlist'

import { brevoOf, type ApiEnv } from './requests'
import { sentryOptions } from './sentry-options'

const reportFault = (event: string, error: unknown): void => {
  log({ service: 'waitlist', event, reason: errorIdentity(error) })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: 'waitlist join' } },
  })
}

// Reachable only through the site Worker's service binding, so it adds no public route to the API.
class WaitlistApi extends WorkerEntrypoint<ApiEnv> {
  async join(
    email: string,
    token: string,
    ip: string,
    seasonLog = false
  ): Promise<WaitlistJoin> {
    return joinWaitlist(
      { email, token, ip, seasonLog },
      {
        clerk: {
          apiUrl: this.env.CLERK_API_URL,
          secretKey: this.env.CLERK_SECRET_KEY,
        },
        turnstile: {
          url: this.env.TURNSTILE_URL,
          secretKey: this.env.TURNSTILE_SECRET_KEY,
        },
        brevo: brevoOf(this.env),
      },
      reportFault
    )
  }
}

export const Waitlist = Sentry.withSentry(sentryOptions, WaitlistApi)
