// Uploads an Activity to the fake Intervals.icu and sends its webhook, as a Garmin syncing does.
// The webhook's body carries the fixed local secret, LOCAL_WEBHOOK_SECRET in backend/tests/fake-intervals/local.ts, where Intervals.icu puts it.
// A new ID each run, as the fake keeps its history across runs.
const id = `${PREFIX}-${Date.now()}`
// Named apart too, so a flow finds this run's Activity rather than an earlier run's.
const name = `${NAME} ${String(Date.now()).slice(-4)}`
output.name = name
const started = new Date(Date.now() - Number(HOURS_AGO) * 3600 * 1000)
const activity = {
  id,
  type: TYPE,
  name,
  startedAt: started.toISOString(),
  moving: Number(MOVING),
}
// A ride's average power, which the fake also makes its best 20 minutes from.
if (typeof WATTS !== 'undefined') activity.watts = Number(WATTS)
if (typeof INTERVALS_JSON !== 'undefined')
  activity.intervals = JSON.parse(INTERVALS_JSON)
http.post(`${INTERVALS_URL}/_fake/activities/upload`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(activity),
})
// Its training load, as Intervals.icu works it out, when the fake's usual one is not enough to move Form.
if (typeof LOAD !== 'undefined')
  http.post(`${INTERVALS_URL}/_fake/activities/${id}/change`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ icu_training_load: Number(LOAD) }),
  })
http.post(`${INTERVALS_URL}/_fake/webhooks/send`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    to: `${API_URL}/providers/intervals/webhook`,
    secret: 'local-only-intervals-webhook-secret',
    events: [{ type: 'ACTIVITY_UPLOADED', activityId: id }],
  }),
})
