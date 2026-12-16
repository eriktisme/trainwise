import type { Revoking } from '@/domain/contexts/providers'
import type { PostHogDeletion } from '@/domain/platform/posthog'

/** Only `unavailable` is worth trying again; `not found` is an Athlete already erased, or one that may not be. */
export type Erasure =
  | { readonly outcome: 'erased' | 'not found' }
  | {
      readonly outcome: 'unavailable'
      /** The outside service erasing waits on, for a log line and a report. */
      readonly waitingOn: 'Intervals.icu' | 'PostHog'
      readonly retryAfterSeconds: number
    }

export interface ErasurePorts {
  /** Revokes what the Athlete let a Provider give TrainWise, before the token is deleted. */
  readonly revoke: () => Promise<Revoking>
  /** Deletes the PostHog person the app's product events were tied to, with their events. */
  readonly forgetPerson: () => Promise<PostHogDeletion>
  /** Runs every context's eraser in one transaction; false when there is no Athlete it may erase. */
  readonly deleteRows: () => Promise<boolean>
}

/*
 * Revokes first, since the token is gone once the rows are, then deletes the
 * PostHog person, while the Athlete is still there to say whose, then every
 * row in one transaction, so a failure part-way leaves the Athlete whole and
 * a retry starts again. Each step done twice changes nothing.
 */
export const erase = async (ports: ErasurePorts): Promise<Erasure> => {
  const revoking = await ports.revoke()
  if (revoking.outcome === 'unavailable')
    return { ...revoking, waitingOn: 'Intervals.icu' }
  const forgetting = await ports.forgetPerson()
  if (forgetting.outcome === 'unavailable')
    return { ...forgetting, waitingOn: 'PostHog' }
  return (await ports.deleteRows())
    ? { outcome: 'erased' }
    : { outcome: 'not found' }
}
