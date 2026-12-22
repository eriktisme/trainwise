import { env } from 'cloudflare:workers'

import type { JoinResult } from './schema'

export interface WaitlistService {
  join(
    email: string,
    token: string,
    ip: string,
    seasonLog: boolean
  ): Promise<JoinResult>
}

export const waitlist = (): WaitlistService | undefined =>
  (env as { WAITLIST?: WaitlistService }).WAITLIST
