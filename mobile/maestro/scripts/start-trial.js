// Starts a trial at the fake RevenueCat for whoever is signed in to the app, which tells TrainWise, without the App Store's sheet.
http.post(`${REVENUECAT_URL}/v1/_fake/trial`, { body: '{}' })
