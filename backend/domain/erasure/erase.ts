import type { RevenueCatBlock } from '@/domain/contexts/athletes'
import type { Revoking } from '@/domain/contexts/providers'
import type { PostHogDeletion } from '@/domain/platform/posthog'

/** Only `unavailable` is worth trying again; `not found` is an Athlete already erased, or one that may not be. */
export type Erasure =
  | { readonly outcome: 'erased' | 'not found' }
  | {
      readonly outcome: 'unavailable'
      /** The outside service erasing waits on, for a log line and a report. */
      readonly waitingOn: 'PostHog' | 'Anthropic' | 'RevenueCat'
      /** Only when the service named one; each caller has its own wait otherwise. */
      readonly retryAfterSeconds?: number
      /** Anthropic's status when it refused, TrainWise's own fault, which the caller reports. */
      readonly refused?: number
    }

export interface ErasurePorts {
  /** Revokes what the Athlete let a Provider give TrainWise, before the token is deleted; `later` leaves that for later. */
  readonly revoke: () => Promise<Revoking>
  /** Deletes the PostHog person the app's product events were tied to, with their events. */
  readonly forgetPerson: () => Promise<PostHogDeletion>
  /** Deletes the Message Batches the Coach sent at Anthropic; false while one it cancelled still runs, one is still being sent, or Anthropic is unavailable, and its status when it refused. */
  readonly deleteBatches: () => Promise<boolean | { readonly refused: number }>
  /** Deletes the Athlete's customer at RevenueCat for good, by blocking their ID; one it does not have is no failure. */
  readonly blockCustomer: () => Promise<RevenueCatBlock>
  /**
   * Runs every context's eraser in one transaction, which with `revokeLater`
   * also keeps what revoking the token later needs, unless a batch the Coach
   * sent since deleteBatches is still recorded; `not found` when there is no
   * Athlete it may erase.
   */
  readonly deleteRows: (options: {
    readonly revokeLater: boolean
  }) => Promise<'erased' | 'not found' | 'batches left'>
}

/*
 * Revokes first, since the token is gone once the rows are, but never waits
 * for Intervals.icu, whose token can be revoked later, then deletes the
 * PostHog person, while the Athlete is still there to say whose, then the
 * Coach's Message Batches at Anthropic, while their record is, then their
 * RevenueCat customer, while the Athlete's ID can still be looked up, then
 * every row in one transaction, so a failure part-way leaves the Athlete
 * whole and a retry starts again. Each step done twice changes nothing.
 */
export const erase = async (ports: ErasurePorts): Promise<Erasure> => {
  const revoking = await ports.revoke()
  const forgetting = await ports.forgetPerson()
  if (forgetting.outcome === 'unavailable')
    return { ...forgetting, waitingOn: 'PostHog' }
  // A batch still running is cancelled, which takes a moment to end before it can be deleted.
  const waitOnAnthropic: Erasure = {
    outcome: 'unavailable',
    waitingOn: 'Anthropic',
  }
  const deleting = await ports.deleteBatches()
  if (deleting === false) return waitOnAnthropic
  // A refusal leaves every row, so the batches are still recorded to delete once someone fixes it.
  if (deleting !== true)
    return { ...waitOnAnthropic, refused: deleting.refused }
  const customer = await ports.blockCustomer()
  if (customer.outcome === 'unavailable')
    return { ...customer, waitingOn: 'RevenueCat' }
  const deleted = await ports.deleteRows({
    revokeLater: revoking.outcome === 'later',
  })
  return deleted === 'batches left' ? waitOnAnthropic : { outcome: deleted }
}
