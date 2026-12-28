import {
  ENTITLEMENT_ID,
  FAKE_REVENUECAT_KEY,
  FAKE_REVENUECAT_PROJECT,
} from './app'

// Always the fake, like Brevo: the real RevenueCat cannot send a webhook here, so nothing would ask for a read.
export const localRevenueCatBindings = async (
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => ({
  REVENUECAT_URL: await fakeUrl(),
  REVENUECAT_PROJECT_ID: FAKE_REVENUECAT_PROJECT,
  REVENUECAT_API_KEY: FAKE_REVENUECAT_KEY,
  REVENUECAT_ENTITLEMENT_ID: ENTITLEMENT_ID,
})
