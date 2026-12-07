# Training

What each athlete actually did: it keeps their Activities, the sessions a device recorded, so the screens, the Training Engine and the Coach all read the same history.

An Activity belongs to one Athlete, by the Athlete's ID, and holds what a device measures: its Sport, when it started, its moving time, its distance, average heart rate and power where the device recorded them, and its Training Load.
A measure a device did not record, such as the distance of a strength session, is absent rather than zero, so an average never counts it as nothing.

- **Recording.** `recordActivities` adds the Activities the Athlete does not have yet, by their ID, and answers how many were new, so the same Activities arriving twice change nothing.
  Today only the [simulation](../../simulation/README.md) records them; Activities from Intervals.icu arrive with the Import, in a later change, which also records which Provider each came from.
- **Reading.** `activitiesOf` answers every Activity of the Athlete a transaction is for, oldest first.
- **Updates.** `activitiesStoredAfter` answers a page of the Athlete's Activities in the order TrainWise stored them, after a position in that order, for the phone's Update.
  Since an Activity is never changed or removed, what changed since the phone last asked is what was stored after the last Activity it was given, so a page never lists a removal.
  The position keeps the storing time to the microsecond, as text, because a JavaScript `Date` drops the microseconds and a position would then repeat a row forever.
  The storing time is when its transaction began, so an Activity whose transaction began before, but committed after, one already handed out would be skipped.
  Nothing stores one Athlete's Activities in two transactions at once today; once the Import and the nightly pass can overlap, the order needs one that follows commits.
- **Tables.** `training.activities`, in the context's own `training` schema.
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  An Activity is recorded and read, never changed, so the API holds only `SELECT` and `INSERT` on it.
- **Across athletes.** A query across athletes sees every real Athlete's Activities and no Synthetic Athlete's, as [Looking across athletes](../../../README.md#looking-across-athletes) explains.
- **Entry points.** `index.ts` exports `recordActivities`, `activitiesOf`, `activitiesStoredAfter` and the `Activity` type.
