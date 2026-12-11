// Sets the fake Intervals.icu's wellness, as a watch syncing its nights does: DAYS days of made-up history up to today, and last night's sleep when SLEEP_HOURS is given.
// Filed under the phone's own day, which a simulator shares with this Mac, since TrainWise reads the Athlete's day.
const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
http.post(`${INTERVALS_URL}/_fake/wellness`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ days: Number(DAYS) }),
})
if (typeof SLEEP_HOURS !== 'undefined')
  http.post(`${INTERVALS_URL}/_fake/wellness/${today}`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sleepSecs: Number(SLEEP_HOURS) * 3600 }),
  })
