import { z } from 'zod/mini'

/**
 * What the waitlist form sends: a full email address, such as name@example.com.
 * The form checks it before posting and the route again on arrival. It is
 * lowercased, so one person cannot join twice with different capitals.
 */
export const WaitlistRequest = z.object({
  email: z.pipe(z.string().check(z.trim(), z.toLowerCase()), z.email()),
})

export type WaitlistRequest = z.infer<typeof WaitlistRequest>

/** Clerk's answer to a new waitlist entry, or the existing one for an address it already had; only its id is read, to know the answer is one. */
export const ClerkWaitlistEntry = z.object({
  id: z.string().check(z.minLength(1)),
})

/** What the route answers the form with when asked for JSON. */
export const WaitlistAnswer = z.object({
  result: z.enum(['joined', 'invalid', 'failed']),
})

export type JoinResult = z.infer<typeof WaitlistAnswer>['result']
