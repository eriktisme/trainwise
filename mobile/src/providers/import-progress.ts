import { formatCount } from '@/format/format'

import type * as schema from '@/db/schema'

type Progress = Pick<
  typeof schema.importProgress.$inferSelect,
  'status' | 'activities'
>

export type ImportNotice =
  | { readonly kind: 'running'; readonly label: string }
  | {
      readonly kind: 'failed'
      readonly title: string
      readonly message: string
    }

const activities = (count: number) =>
  `${formatCount(count)} ${count === 1 ? 'Activity' : 'Activities'}`

/** What Home says about the Import, or nothing once it is done, so it disappears. */
export const describeImport = (
  progress: Progress | undefined
): ImportNotice | undefined => {
  if (progress === undefined || progress.status === 'done') return undefined
  if (progress.status === 'running')
    return {
      kind: 'running',
      label:
        progress.activities === 0
          ? 'Bringing in your training from Intervals.icu'
          : `Bringing in your training: ${activities(progress.activities)} so far`,
    }
  return {
    kind: 'failed',
    title: 'Not all your training came in',
    message: `Bringing in your training stopped after ${activities(progress.activities)}. Disconnect Intervals.icu and connect it again to bring in the rest.`,
  }
}
