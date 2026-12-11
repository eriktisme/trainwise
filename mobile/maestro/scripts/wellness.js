// Sets the fake Intervals.icu's wellness, as a watch syncing its nights does: DAYS days of made-up history up to today, and today's sleep when SLEEP_HOURS is given.
// The fake files each day under its UTC date.
http.post(`${INTERVALS_URL}/_fake/wellness`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ days: Number(DAYS) }),
})
if (typeof SLEEP_HOURS !== 'undefined')
  http.post(
    `${INTERVALS_URL}/_fake/wellness/${new Date().toISOString().slice(0, 10)}`,
    {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sleepSecs: Number(SLEEP_HOURS) * 3600 }),
    }
  )
