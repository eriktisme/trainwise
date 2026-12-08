import type { Revoking } from '@/domain/contexts/providers'

/** Only `unavailable` is worth trying again; `not found` is an Athlete already erased, or one that may not be. */
export type Erasure =
  | { readonly outcome: 'erased' | 'not found' }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds: number }

export interface ErasurePorts {
  /** Revokes what the Athlete let a Provider give TrainWise, before the token is deleted. */
  readonly revoke: () => Promise<Revoking>
  /** Runs every context's eraser in one transaction; false when there is no Athlete it may erase. */
  readonly deleteRows: () => Promise<boolean>
}

/*
 * Revokes first, since the token is gone once the rows are, then deletes every
 * row in one transaction, so a failure part-way leaves the Athlete whole and
 * a retry starts again. Each step done twice changes nothing.
 */
export const erase = async (ports: ErasurePorts): Promise<Erasure> => {
  const revoking = await ports.revoke()
  if (revoking.outcome === 'unavailable') return revoking
  return (await ports.deleteRows())
    ? { outcome: 'erased' }
    : { outcome: 'not found' }
}
