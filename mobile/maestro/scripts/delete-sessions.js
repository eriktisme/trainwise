// Deletes from the fake Intervals.icu every session an earlier run uploaded under one of PREFIXES, separated by commas, and sends its webhook, as deleting one on Intervals.icu does.
// Every Athlete connected to the fake then drops it, so today's Workout is no longer done.
const { ids } = json(
  http.post(`${INTERVALS_URL}/_fake/activities/delete`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: PREFIXES.split(',') }),
  }).body
)
if (ids.length > 0)
  http.post(`${INTERVALS_URL}/_fake/webhooks/send`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: `${API_URL}/providers/intervals/webhook`,
      secret: 'local-only-intervals-webhook-secret',
      events: ids.map((id) => ({ type: 'ACTIVITY_DELETED', activityId: id })),
    }),
  })
