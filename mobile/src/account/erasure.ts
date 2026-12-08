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
  | { readonly step: 'failed'; readonly reason: 'offline' | 'synthetic' }
  | {
      readonly step: 'failed'
      /** Sending again finishes it, after the seconds the API asked for, if it named any. */
      readonly reason: 'unavailable'
      readonly retryAfterSeconds?: number
    }

export type ErasingIntent = 'ask' | 'cancel' | 'erase'

export const START: Erasing = { step: 'start' }

export interface ErasingPorts {
  /** Whether the phone has a connection now; erasing needs one, so nothing is sent without it. */
  readonly online: () => Promise<boolean>
  /** Stops syncing and remembers the erasure began, before anything is sent. */
  readonly begin: () => void
  /** Sends `DELETE /v1/me`, which answers once nothing of the account is left. */
  readonly erase: () => Promise<ApiResult<unknown>>
  /** Whether Clerk itself says the User or their session is gone, as it is once the account is erased. */
  readonly userGone: () => Promise<boolean>
  /** Signs out and deletes the phone's own copy, once TrainWise has erased the account. */
  readonly finish: () => Promise<void>
  /** Syncs again, if erasing stopped it, and forgets the erasure began, once the Athlete keeps their account. */
  readonly keep: () => void
}

const unavailable = (retryAfterSeconds?: number): Erasing => ({
  step: 'failed',
  reason: 'unavailable',
  ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
})

/** The next step of deleting the account, for `useActionState`. */
export const nextErasing = async (
  ports: ErasingPorts,
  intent: ErasingIntent
): Promise<Erasing> => {
  if (intent === 'ask') return { step: 'confirm' }
  if (intent === 'cancel') {
    ports.keep()
    return START
  }
  if (!(await ports.online())) return { step: 'failed', reason: 'offline' }
  ports.begin()
  const erased = await ports.erase()
  // A lost answer leaves the session gone, so only Clerk's word that it is gone counts as erased.
  if (
    erased.ok ||
    (erased.reason === 'signed out' && (await ports.userGone()))
  ) {
    await ports.finish()
    return { step: 'erased' }
  }
  if (erased.reason === 'rejected' && erased.status === 403) {
    ports.keep()
    return { step: 'failed', reason: 'synthetic' }
  }
  if (erased.reason === 'offline') return { step: 'failed', reason: 'offline' }
  return unavailable(erased.retryAfterSeconds)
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

export interface ErasureMarker {
  /** The User whose erasure began on this phone and has not finished here, if any. */
  readonly erasing: () => string | null
  readonly forget: (userId: string) => void
  readonly clear: () => void
}

/**
 * Settles an erasure whose answer never came, such as when the app was
 * killed after Clerk deleted the User: once that User has no session here,
 * the phone forgets their file and says the account is deleted. Runs at
 * launch and whenever who is signed in changes; someone signed in has read
 * the notice.
 */
export const settleErasure = (
  marker: ErasureMarker,
  signedIn: string | null
): void => {
  if (signedIn !== null) noteErased(false)
  const erasing = marker.erasing()
  if (erasing === null || erasing === signedIn) return
  marker.forget(erasing)
  marker.clear()
  if (signedIn === null) noteErased(true)
}
