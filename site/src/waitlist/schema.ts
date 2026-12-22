import { z } from 'zod/mini'

// Lowercased, so one person cannot join twice with different capitals.
export const WaitlistRequest = z.object({
  email: z.pipe(
    z.string().check(z.trim(), z.toLowerCase(), z.maxLength(254)),
    z.email()
  ),
  // "Send me the season log", unticked unless they tick it, since consent to email is its own choice.
  seasonLog: z.boolean(),
})

export type WaitlistRequest = z.infer<typeof WaitlistRequest>

export const WaitlistAnswer = z.object({
  result: z.enum(['joined', 'invalid', 'unverified', 'failed']),
})

export type JoinResult = z.infer<typeof WaitlistAnswer>['result']
