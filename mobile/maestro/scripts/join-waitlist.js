// Puts whoever last opened the paywall on the fake Clerk's waitlist, as if they had joined before launch.
http.post(`${INTERVALS_URL}/_fake/clerk/waitlist/in-app`, { body: '{}' })
