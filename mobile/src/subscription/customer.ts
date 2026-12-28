import type Purchases from 'react-native-purchases'

/** What says who buys, of RevenueCat's SDK. */
export type StoreSdk = Pick<
  typeof Purchases,
  'configure' | 'getAppUserID' | 'isConfigured'
>

/**
 * Makes the SDK buy as this Athlete, or throws. It is always configured with
 * their ID: logIn names the last Athlete too, whom RevenueCat refuses once
 * erased, and configure after a logIn can hand back the last one.
 */
export const buyAs = async (
  sdk: StoreSdk,
  apiKey: string,
  id: string
): Promise<void> => {
  if ((await sdk.isConfigured()) && (await sdk.getAppUserID()) === id) return
  sdk.configure({ apiKey, appUserID: id })
  if ((await sdk.getAppUserID()) !== id)
    throw new Error('RevenueCat still buys as another Athlete.')
}
