import type { CommandOutcome } from '../domain/command'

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

/** One Command's transaction: its ledger entry and its context's change commit together or not at all. */
export interface CommandTransaction<Scope> {
  readonly ledger: CommandLedger
  /**
   * Runs a handler so that a refusal leaves nothing it wrote, and a record it
   * adds that already exists, even another Athlete's, becomes a refusal.
   */
  readonly attempt: (
    handle: (athlete: Scope) => Promise<CommandOutcome>
  ) => Promise<CommandOutcome>
}

export type InTransaction<Scope> = <T>(
  work: (unit: CommandTransaction<Scope>) => Promise<T>
) => Promise<T>
