import { z } from 'zod'

import { Activity } from './activities'
import { ImportProgress } from './imports'
import { Thresholds } from './thresholds'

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
  /**
   * The Athlete's Thresholds and Zones, whole, on every page, since they are
   * small; null until they are first copied, and absent from an older API.
   */
  thresholds: Thresholds.nullable().optional(),
  /** Opaque: the phone sends it back as `?cursor=` to ask for what changed after this page. */
  cursor: z.string().min(1),
  /** True when more changes wait, so the phone asks again straight away with the new cursor. */
  hasMore: z.boolean(),
  /**
   * The Import as it stands now, on every page rather than as a change, or
   * null when there is none, such as after a disconnect. Absent from an API
   * that predates it, which the phone takes as nothing to change.
   */
  import: ImportProgress.nullable().optional(),
})

export type UpdatePage = z.infer<typeof UpdatePage>
