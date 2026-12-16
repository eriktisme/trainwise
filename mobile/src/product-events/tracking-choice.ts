import type { TrackingChoice } from '@repo/contracts'

/** Where the choice last saved to send is kept, with whose it was. */
export interface ChoiceStore {
  readonly getItemSync: (key: string) => string | null
  readonly setItemSync: (key: string, value: string) => void
}

const KEY = 'tracking choice sent'

/**
 * Saves the iPhone's tracking setting for TrainWise to send to the Athlete,
 * only when it is not the one this person last saved, so a launch or a
 * return to the front sends a change and nothing else.
 */
export const keepTrackingChoice = (
  { store, save }: { readonly store: ChoiceStore; readonly save: () => void },
  userId: string,
  choice: TrackingChoice
): void => {
  const kept = `${userId} ${choice}`
  if (store.getItemSync(KEY) === kept) return
  save()
  store.setItemSync(KEY, kept)
}
