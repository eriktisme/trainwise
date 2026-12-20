// Finishes a workout in the fake Hevy from TrainWise's first routine, as an Athlete following it would, and sends Hevy's webhook.
// Sets output.done once it did; until TrainWise has filled a routine there is nothing to follow, so the flow runs this again.
const { routines } = json(http.get(`${INTERVALS_URL}/_fake/hevy/routines`).body)
const routine = routines.find(
  (each) =>
    each.title.startsWith('TrainWise') === false && each.exercises.length > 0
)
output.done = false
if (routine !== undefined) {
  const name = `E2E strength ${Date.now()}`
  http.post(`${INTERVALS_URL}/_fake/hevy/workouts`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routineId: routine.id, title: name, minutes: 40 }),
  })
  http.post(`${INTERVALS_URL}/_fake/hevy/webhooks/send`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: `${API_URL}/providers/hevy/webhook` }),
  })
  output.name = name
  output.done = true
}
