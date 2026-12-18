import { z } from 'zod/mini'

/**
 * What the waitlist form sends: a full email address, such as name@example.com,
 * of at most 254 characters. It is lowercased, so one person cannot join twice
 * with different capitals.
 */
export const WaitlistRequest = z.object({
  email: z.pipe(
    z.string().check(z.trim(), z.toLowerCase(), z.maxLength(254)),
    z.email()
  ),
})

export type WaitlistRequest = z.infer<typeof WaitlistRequest>

export const WaitlistAnswer = z.object({
  result: z.enum(['joined', 'invalid', 'unverified', 'failed']),
})

export type JoinResult = z.infer<typeof WaitlistAnswer>['result']
