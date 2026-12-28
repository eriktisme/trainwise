import { useSyncExternalStore } from 'react'

import type { Offer } from './offer'
import { offerStore } from './offer-store'
import { type Failure, loadOffer } from './store'

export type OfferState = Offer | Failure | 'loading'

const store = offerStore(loadOffer)

/** What TrainWise sells this Athlete, asked while the screen is open, and `reload` to ask again. */
export const useOffer = (): {
  readonly offer: OfferState
  readonly reload: () => Promise<void>
} => ({
  offer: useSyncExternalStore(store.subscribe, store.read),
  reload: store.reload,
})
