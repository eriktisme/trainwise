import { z } from 'zod'

/** What the waitlist form sends: a full email address, such as name@example.com. The form checks it before posting and the route again on arrival. */
export const WaitlistRequest = z.object({
  email: z.string().trim().pipe(z.email()),
})

export type WaitlistRequest = z.infer<typeof WaitlistRequest>

/** Clerk's answer to a new waitlist entry, or the existing one for an address it already had; only its id is read, to know the answer is one. */
export const ClerkWaitlistEntry = z.object({ id: z.string().min(1) })

/** What the route answers the form with when asked for JSON. */
export const WaitlistAnswer = z.object({
  result: z.enum(['joined', 'invalid', 'failed']),
})

export type JoinResult = z.infer<typeof WaitlistAnswer>['result']
