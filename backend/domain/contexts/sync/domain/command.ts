import type { CommandName, CommandPayload } from '@repo/contracts'

import type { Part } from './order'

/** How a context answered a Command: accepted, or refused with a reason. */
export type CommandOutcome =
  | {
      readonly status: 'accepted'
      /** Parts it changed that its payload does not name, such as the Availability a Proposal raised. */
      readonly also?: readonly Part[]
    }
  | {
      readonly status: 'refused'
      /** For code, such as `goal event in the past`; never changes once a Command uses it. */
      readonly reason: string
      /** For the Athlete, in one sentence the app shows as it is. */
      readonly message: string
      /** False for a refusal that may not hold when the Command is sent again, such as a spent budget, so the ledger never keeps it. */
      readonly remembered?: false
      /** True when what the handler wrote stays, such as the new Draft it offers instead; any other refusal rolls it back. */
      readonly keepsWrites?: true
    }

export const ACCEPTED: CommandOutcome = { status: 'accepted' }

export const refused = (reason: string, message: string): CommandOutcome => ({
  status: 'refused',
  reason,
  message,
})

export const refusedForNow = (
  reason: string,
  message: string
): CommandOutcome => ({ status: 'refused', reason, message, remembered: false })

/** What a handler knows about the Command besides its payload. */
export interface CommandFacts {
  readonly id: string
  /** When the Athlete made the change on the phone, which may be long before it arrived. */
  readonly createdAt: Date
  /** Another phone changed the same thing later, so only what `ORDER` keeps of a late change is left to do. */
  readonly late?: boolean
  /** Another phone made the last change to the same thing, before this one. */
  readonly overtakes?: boolean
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
