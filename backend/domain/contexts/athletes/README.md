# Athletes

Who TrainWise coaches: it turns the identity a person signs in with into their Athlete, and keeps what TrainWise knows about them.

A User, the Clerk identity, has exactly one Athlete, and everything else a person owns belongs to that Athlete.
The Athlete is made on the User's first signed-in request, with an empty Athlete Profile, so no request ever arrives for a User without one and the app needs no separate sign-up call.
Later slices fill the Athlete Profile with Thresholds, Zones and what TrainWise learns about the Athlete's training.

- **Making the Athlete.** `signIn` adds the Athlete with `ON CONFLICT DO NOTHING` on the unique User, then reads it if it was already there.
  When two first requests arrive together, Postgres makes the second wait for the first and then add nothing, so a User never gets two Athletes.
- **Synthetic Athletes.** `addSyntheticAthlete` makes the User's Athlete a [Synthetic Athlete](../../simulation/README.md), flagged as made up, or finds the one already made.
  The flag is set when the Athlete is made and never changes, since no role may update the table, and a User whose Athlete is real is refused, so a person's own training is never flagged or mixed with made-up data.
- **Its ID.** The API makes the Athlete's UUIDv7, since no request from the app makes an Athlete; records the app makes still get their IDs on the phone.
- **Tables.** `athletes.athletes` and `athletes.athlete_profiles`, in the context's own `athletes` schema.
  `athletes.athletes` is the one table a row is also found by its User, as [row-level security](../../../README.md#row-level-security) explains.
- **Entry points.** `index.ts` exports `signIn`, which scopes a request's transaction to its Athlete, `addSyntheticAthlete`, and `currentAthlete`, which reads that Athlete.
