import { CANNOT_REACH_CHANGES_KEPT, NO_ANSWER_TITLES } from '@/api/no-answer'
import type * as schema from '@/db/schema'

type UpdateState = Pick<
  typeof schema.updateState.$inferSelect,
  'updatedAt' | 'failure'
>

/**
 * What a screen shows: what the phone holds, or, with nothing there yet,
 * why. Data on the phone always wins, so a screen opens offline with what
 * it last had.
 */
export type ScreenState = 'ready' | 'loading' | 'failed' | 'empty'

export const screenState = (
  hasData: boolean,
  update: UpdateState | undefined
): ScreenState => {
  if (hasData) return 'ready'
  // Once a whole Update has arrived, nothing there means there is nothing yet.
  if (update?.updatedAt != null) return 'empty'
  return update?.failure == null ? 'loading' : 'failed'
}

/** Why the first Update brought nothing, telling no connection, no answer and a fault of TrainWise's or the phone's own apart. */
export const whyNotHere = (
  failure: UpdateState['failure'] | undefined,
  { title, what }: { readonly title: string; readonly what: string }
): { readonly title: string; readonly message: string } => {
  switch (failure) {
    case 'offline':
      return {
        title: NO_ANSWER_TITLES.offline,
        message: `TrainWise needs a connection once to bring in ${what}. After that it opens on this phone without one.`,
      }
    case 'unreachable':
      return { title, message: CANNOT_REACH_CHANGES_KEPT }
    case 'not stored':
      return { title, message: 'Could not update. Try again in a moment.' }
    default:
      return {
        title,
        message:
          'Something went wrong at TrainWise. Trying again usually works.',
      }
  }
}
