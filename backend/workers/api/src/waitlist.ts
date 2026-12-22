import { WorkerEntrypoint } from 'cloudflare:workers'

import { joinWaitlist, type WaitlistJoin } from '@/domain/platform/waitlist'

import { brevoOf, type ApiEnv } from './requests'

// Reachable only through the site Worker's service binding, so it adds no public route to the API.
export class Waitlist extends WorkerEntrypoint<ApiEnv> {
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
      }
    )
  }
}
