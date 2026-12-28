import { useSyncExternalStore } from 'react'

import type { Offer } from './offer'
import { type Failure, loadOffer } from './store'

export type OfferState = Offer | Failure | 'loading'

interface OfferStore {
  readonly subscribe: (onChange: () => void) => () => void
  readonly read: () => OfferState
  readonly load: () => Promise<void>
}

const stores = new Map<string, OfferStore>()

const storeOf = (offering: string): OfferStore => {
  const existing = stores.get(offering)
  if (existing !== undefined) return existing
  let state: OfferState = 'loading'
  const listeners = new Set<() => void>()
  const load = async () => {
    state = await loadOffer(offering)
    for (const listener of listeners) listener()
  }
  const store: OfferStore = {
    subscribe: (onChange) => {
      listeners.add(onChange)
      // Asked each time the paywall opens, since a price or a used trial may have changed.
      if (listeners.size === 1) void load()
      return () => {
        listeners.delete(onChange)
        if (listeners.size === 0) state = 'loading'
      }
    },
    read: () => state,
    load,
  }
  stores.set(offering, store)
  return store
}

/** What an offering sells, asked of the store while the screen is open, and `reload` to ask again. */
export const useOffer = (offering: string) => {
  const store = storeOf(offering)
  return {
    offer: useSyncExternalStore(store.subscribe, store.read),
    reload: store.load,
  }
}
