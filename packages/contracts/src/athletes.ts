import { z } from 'zod'

import { Entitlement } from './entitlements'

export const Athlete = z.object({
  id: z.uuid(),
  // Optional, so an app still parses an API that predates it.
  synthetic: z.boolean().default(false),
  createdAt: z.iso.datetime(),
  /** Absent from an API that predates it. */
  entitlement: Entitlement.optional(),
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
 * The iPhone's Allow Apps to Request to Track setting for TrainWise, which
 * builds before `answerConsent` sent; the API keeps the Command for their
 * outboxes and stores nothing from it, since the setting is not consent.
 */
export const TrackingChoice = z.enum(['granted', 'denied', 'undetermined'])

export type TrackingChoice = z.infer<typeof TrackingChoice>

/** The payload of `setTrackingChoice`, which only older builds send. */
export const SetTrackingChoice = z.object({ choice: TrackingChoice })

export type SetTrackingChoice = z.infer<typeof SetTrackingChoice>
