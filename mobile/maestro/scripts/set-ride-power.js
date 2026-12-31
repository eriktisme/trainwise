// Sets the threshold power of the Athlete's rides at the fake Intervals.icu, as they do in its settings, and sends its webhook; `none` for WATTS clears it.
// Every Athlete connected to the fake shares it, so a flow that changes it puts back 248 as it ends.
const { issued } = json(http.get(`${INTERVALS_URL}/_fake/tokens`).body)
// The fake changes settings only for a connected Athlete, as Intervals.icu does.
http.put(`${INTERVALS_URL}/api/v1/athlete/0/sport-settings/Ride`, {
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${issued[issued.length - 1]}`,
  },
  body: JSON.stringify({ ftp: WATTS === 'none' ? null : Number(WATTS) }),
})
http.post(`${INTERVALS_URL}/_fake/webhooks/send`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    to: `${API_URL}/providers/intervals/webhook`,
    secret: 'local-only-intervals-webhook-secret',
    events: [{ type: 'SPORT_SETTINGS_UPDATED' }],
  }),
})
