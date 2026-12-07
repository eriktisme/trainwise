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
