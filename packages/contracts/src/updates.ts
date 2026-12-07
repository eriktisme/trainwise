import { z } from 'zod'

import { Activity } from './activities'

/** What changed in one kind of record: records to add or replace, and IDs to remove. */
const RecordChanges = <T extends z.ZodType>(record: T) =>
  z.object({
    changed: z.array(record),
    removed: z.array(z.uuid()),
  })

/**
 * One page of an Update: what changed for the signed-in Athlete since a
 * cursor, as `GET /v1/updates` answers it.
 */
export const UpdatePage = z.object({
  activities: RecordChanges(Activity),
  /** Opaque: the phone sends it back as `?cursor=` to ask for what changed after this page. */
  cursor: z.string().min(1),
  /** True when more changes wait, so the phone asks again straight away with the new cursor. */
  hasMore: z.boolean(),
})

export type UpdatePage = z.infer<typeof UpdatePage>
