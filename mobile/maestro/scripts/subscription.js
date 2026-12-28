// Puts an Athlete's subscription in a STATE at the fake RevenueCat, such as expired, and sends its webhook, as the App Store would have it do.
http.post(`${REVENUECAT_URL}/_fake/revenuecat/subscribers/${ATHLETE_ID}`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ state: STATE }),
})
http.post(`${REVENUECAT_URL}/_fake/revenuecat/webhooks/send`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    to: `${API_URL}/webhooks/revenuecat`,
    id: ATHLETE_ID,
  }),
})
