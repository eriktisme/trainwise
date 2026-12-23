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
export type ScreenState = 'ready' | 'loading' | 'offline' | 'failed' | 'empty'

export const screenState = (
  hasData: boolean,
  update: UpdateState | undefined
): ScreenState => {
  if (hasData) return 'ready'
  // Once a whole Update has arrived, nothing there means there is nothing yet.
  if (update?.updatedAt != null) return 'empty'
  const failure = update?.failure ?? null
  if (failure === null) return 'loading'
  return failure === 'offline' ? 'offline' : 'failed'
}

/** Why the first Update failed, never blaming TrainWise's server for a page the phone could not store. */
export const whyFailed = (
  update: Pick<UpdateState, 'failure'> | undefined
): string =>
  update?.failure === 'not stored'
    ? 'Could not update. Try again in a moment.'
    : 'TrainWise could not reach its server. Trying again usually works.'
