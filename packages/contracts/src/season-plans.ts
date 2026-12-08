import { z } from 'zod'

/** The payload of the command that asks the Training Engine for a Draft of the Season Plan. */
export const DraftSeasonPlan = z.object({
  /** A UUIDv7, made on the phone, which the Draft keeps, so the phone can approve it. */
  id: z.uuid(),
  /** The first day it may plan, the phone's today, as an ISO 8601 calendar date. */
  startsOn: z.iso.date(),
})

export type DraftSeasonPlan = z.infer<typeof DraftSeasonPlan>

/** The payload of the command that makes a Draft the Athlete's current Season Plan. */
export const ApproveSeasonPlan = z.object({ id: z.uuid() })

export type ApproveSeasonPlan = z.infer<typeof ApproveSeasonPlan>
