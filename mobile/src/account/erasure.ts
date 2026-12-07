import type { ApiResult } from '@/api/client'

/**
 * Where deleting the account has got: `start` names what goes, `confirm` asks
 * the second time, and `failed` says why nothing finished, with Try again.
 * The last step signs out, so a person never stays on a screen past it.
 */
export type Erasing =
  | { readonly step: 'start' }
  | { readonly step: 'confirm' }
  | { readonly step: 'erased' }
  | {
      readonly step: 'failed'
      /** `offline`: nothing was sent; `unavailable`: sending again finishes it; `synthetic`: never this way. */
      readonly reason: 'offline' | 'unavailable' | 'synthetic'
    }

export type ErasingIntent = 'ask' | 'cancel' | 'erase'

export const START: Erasing = { step: 'start' }

export interface ErasingPorts {
  /** Whether the phone has a connection now; erasing needs one, so nothing is sent without it. */
  readonly online: () => Promise<boolean>
  /** Sends `DELETE /v1/me`, which answers once nothing of the account is left. */
  readonly erase: () => Promise<ApiResult<unknown>>
  /** Signs out and deletes the phone's own copy, once TrainWise has erased the account. */
  readonly finish: () => Promise<void>
}

/** The next step of deleting the account, for `useActionState`. */
export const nextErasing = async (
  ports: ErasingPorts,
  intent: ErasingIntent
): Promise<Erasing> => {
  if (intent === 'ask') return { step: 'confirm' }
  if (intent === 'cancel') return START
  if (!(await ports.online())) return { step: 'failed', reason: 'offline' }
  const erased = await ports.erase()
  if (erased.ok || erased.reason === 'signed out') {
    // Signed out means Clerk already deleted the User, on a try whose answer was lost.
    await ports.finish()
    return { step: 'erased' }
  }
  return {
    step: 'failed',
    reason:
      erased.reason === 'offline'
        ? 'offline'
        : erased.reason === 'rejected'
          ? 'synthetic'
          : 'unavailable',
  }
}

/*
 * Whether this run of the app has just erased an account, which the sign-in
 * screen says, since signing out leaves the screen that did it. Kept outside
 * React, as the account is gone by the time sign-in draws.
 */
let erasedNotice = false
const listeners = new Set<() => void>()

export const noteErased = (shown: boolean): void => {
  erasedNotice = shown
  for (const listener of listeners) listener()
}

export const subscribeToErased = (onChange: () => void): (() => void) => {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export const wasErased = (): boolean => erasedNotice
