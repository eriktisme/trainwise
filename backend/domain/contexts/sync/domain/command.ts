import type { CommandName, CommandPayload } from '@repo/contracts'

/** How a context answered a Command: accepted, or refused with a reason. */
export type CommandOutcome =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      /** For code, such as `goal event in the past`; never changes once a Command uses it. */
      readonly reason: string
      /** For the Athlete, in one sentence the app shows as it is. */
      readonly message: string
    }

export const ACCEPTED: CommandOutcome = { status: 'accepted' }

export const refused = (reason: string, message: string): CommandOutcome => ({
  status: 'refused',
  reason,
  message,
})

/** What a handler knows about the Command besides its payload. */
export interface CommandFacts {
  readonly id: string
  /** When the Athlete made the change on the phone, which may be long before it arrived. */
  readonly createdAt: Date
}

/**
 * Handles one Command for the Athlete its scope is bound to, in the
 * transaction that records it in the ledger. It writes only its own
 * context's tables, and returns a refusal rather than throwing one.
 */
export type CommandHandler<N extends CommandName, Scope> = (
  athlete: Scope,
  payload: CommandPayload<N>,
  command: CommandFacts
) => Promise<CommandOutcome>

/** Handlers by Command name: what a context exports from its `index.ts`, and what the API puts together. */
export type CommandHandlers<Scope> = {
  readonly [N in CommandName]?: CommandHandler<N, Scope>
}
