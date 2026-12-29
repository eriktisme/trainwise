import type { TestEnvironment } from '@evandam93/dev-env'

import type { SubscriberState } from '@/tests/fake-revenuecat/app'
import { waitForRows } from '@/tests/jobs'

const post = (environment: TestEnvironment, path: string, body: unknown) =>
  fetch(`${environment.services.revenuecat?.url}/_fake/revenuecat${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

/** Puts the Athlete's subscription in a state at the fake RevenueCat, telling no one. */
export const atRevenueCat = (
  environment: TestEnvironment,
  athleteId: string,
  state: SubscriberState,
  sandbox = false
) => post(environment, `/subscribers/${athleteId}`, { state, sandbox })

/** Puts the Athlete's subscription in a state at the fake RevenueCat, announces it by webhook, and waits until TrainWise read it. */
export const subscribed = async (
  environment: TestEnvironment,
  ownerUrl: string,
  athleteId: string,
  state: SubscriberState
): Promise<void> => {
  const since = new Date().toISOString()
  await atRevenueCat(environment, athleteId, state)
  await post(environment, '/webhooks/send', {
    to: `${environment.services.api?.url}/webhooks/revenuecat`,
    id: athleteId,
  })
  await waitForRows(
    ownerUrl,
    `select 1 from athletes.entitlements where athlete_id = '${athleteId}' and read_at >= '${since}'`,
    (rows) => rows.length === 1
  )
}
