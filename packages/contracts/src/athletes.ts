import { z } from 'zod'

export const Athlete = z.object({
  id: z.uuid(),
  // Optional, so an app still parses an API that predates it.
  synthetic: z.boolean().default(false),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>

/** `DELETE /v1/me` once nothing of the account is left: every row, the Intervals.icu token and the Clerk User. */
export const ErasedAccount = z.object({ status: z.literal('erased') })

/**
 * Why `DELETE /v1/me` erased nothing yet: a Synthetic Athlete is never
 * erased this way, with 403, and `unavailable`, with 503 and Retry-After,
 * means Intervals.icu, PostHog or Clerk did not answer, so the same request again finishes.
 */
export const ErasureRefusal = z.object({
  error: z.enum(['synthetic athlete', 'unavailable']),
})

/**
 * The iPhone's Allow Apps to Request to Track setting for TrainWise, as iOS
 * reports it without asking: `undetermined` until the Athlete is asked, and
 * `denied` too when a parent or a profile restricts it. Android has no such
 * setting and reports `granted`.
 */
export const TrackingChoice = z.enum(['granted', 'denied', 'undetermined'])

export type TrackingChoice = z.infer<typeof TrackingChoice>

/** The payload of `setTrackingChoice`, which the phone sends whenever the setting it reads differs from what it last sent. */
export const SetTrackingChoice = z.object({ choice: TrackingChoice })

export type SetTrackingChoice = z.infer<typeof SetTrackingChoice>
