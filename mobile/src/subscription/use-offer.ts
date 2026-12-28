import { useSyncExternalStore } from 'react'

import type { Offer } from './offer'
import { type Failure, loadOffer } from './store'

export type OfferState = Offer | Failure | 'loading'

let state: OfferState = 'loading'
const listeners = new Set<() => void>()

const load = async () => {
  state = await loadOffer()
  for (const listener of listeners) listener()
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange)
  // Asked each time the paywall opens, since a price or a used trial may have changed.
  if (listeners.size === 1) void load()
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) state = 'loading'
  }
}

/** What TrainWise sells this Athlete, asked while the screen is open, and `reload` to ask again. */
export const useOffer = () => ({
  offer: useSyncExternalStore(subscribe, () => state),
  reload: load,
})
