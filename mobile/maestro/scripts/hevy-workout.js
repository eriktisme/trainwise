// Finishes a strength workout in the fake Hevy, with a squat, a Romanian deadlift, a split squat and a plank, and sends Hevy's webhook.
// The fake adds a warm-up set before each exercise's first; output.name is the workout's title, to find it on Home.
const name = `E2E strength ${Date.now()}`
const sets = (count, set) => Array.from({ length: count }, () => set)
http.post(`${INTERVALS_URL}/_fake/hevy/workouts`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title: name,
    minutes: 40,
    exercises: [
      {
        exercise_template_id: 'D04AC939',
        sets: sets(3, { weight_kg: 80, reps: 5 }),
      },
      {
        exercise_template_id: '2B4B7310',
        sets: sets(3, { weight_kg: 60, reps: 8 }),
      },
      {
        exercise_template_id: 'B5D3A742',
        sets: sets(2, { weight_kg: 16, reps: 8 }),
      },
      {
        exercise_template_id: 'C6C9B8A0',
        sets: sets(3, { duration_seconds: 45 }),
      },
    ],
  }),
})
http.post(`${INTERVALS_URL}/_fake/hevy/webhooks/send`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ to: `${API_URL}/providers/hevy/webhook` }),
})
output.name = name
