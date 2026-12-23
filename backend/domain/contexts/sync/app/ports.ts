import type { CommandOutcome } from '../domain/command'
import type { Part } from '../domain/order'

/** The ledger of the Commands handled for one Athlete, bound to them when it is made. */
export interface CommandLedger {
  /**
   * Claims a Command not handled before, or answers with how it was handled.
   * A claim of the same Command by another transaction waits until that one ends.
   */
  readonly claim: (
    commandId: string,
    name: string
  ) => Promise<
    | { readonly claimed: true }
    | { readonly claimed: false; readonly outcome: CommandOutcome }
  >
  readonly settle: (commandId: string, outcome: CommandOutcome) => Promise<void>
}

/** A change to parts of what the Athlete has, by the phone it was made on. */
export interface Change {
  readonly parts: readonly Part[]
  readonly phone: string
  readonly madeAt: Date
}

/** When each part was last changed, and on which phone, bound to one Athlete when it is made. */
export interface LatestChanges {
  /**
   * Keeps this change as the latest of each part, unless another phone
   * changed that part later: those it answers as late. A phone's own changes
   * are never late, since it sends them in the order they were made.
   */
  readonly keep: (change: Change) => Promise<{
    readonly late: readonly Part[]
    /** True when another phone made the last change to one of the rest. */
    readonly overtakes: boolean
  }>
}

/** One Command's transaction: its ledger entry and its context's change commit together or not at all. */
export interface CommandTransaction<Scope> {
  readonly ledger: CommandLedger
  /**
   * Runs a handler so that a refusal leaves nothing it wrote, and a record it
   * adds that already exists, even another Athlete's, becomes a refusal.
   */
  readonly attempt: (
    handle: (athlete: Scope, latest: LatestChanges) => Promise<CommandOutcome>
  ) => Promise<CommandOutcome>
}

export type InTransaction<Scope> = <T>(
  work: (unit: CommandTransaction<Scope>) => Promise<T>
) => Promise<T>
