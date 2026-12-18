import { env } from 'cloudflare:workers'

import type { JoinResult } from './schema'

/** The API Worker's Waitlist entrypoint, which checks Turnstile and adds the address to Clerk. */
export interface WaitlistService {
  join(email: string, token: string, ip: string): Promise<JoinResult>
}

export const waitlist = (): WaitlistService | undefined =>
  (env as { WAITLIST?: WaitlistService }).WAITLIST
