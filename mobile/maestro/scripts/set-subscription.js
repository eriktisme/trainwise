// Puts the subscription of whoever is signed in to the app in a STATE at the fake RevenueCat, such as active, which tells TrainWise.
http.post(`${REVENUECAT_URL}/v1/_fake/subscription`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ state: STATE, product: 'trainwise.yearly' }),
})
