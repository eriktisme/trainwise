// The next time TrainWise asks the fake Clerk for a User, such as for their email, Clerk is out of reach.
const response = http.post(`${INTERVALS_URL}/_fake/clerk/users/fail`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 503 }),
})
if (!response.ok) throw new Error(`The fake Clerk answered ${response.status}.`)
