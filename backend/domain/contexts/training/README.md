# Training

What each athlete actually did: it keeps their Activities, the sessions a device recorded, so the screens, the Training Engine and the Coach all read the same history.

An Activity belongs to one Athlete, by the Athlete's ID, and holds what a device measures: its Sport, when it started, its moving time, its distance, average heart rate and power where the device recorded them, and its Training Load.
A measure a device did not record, such as the distance of a strength session, is absent rather than zero, so an average never counts it as nothing.

- **Recording.** `recordActivities` adds the Activities the Athlete does not have yet, by their ID, and answers how many were new, so the same Activities arriving twice change nothing.
  The [simulation](../../simulation/README.md) records them this way.
- **Recording from a Provider.** `recordActivitiesFrom` stores Activities a Provider sent, with which Provider and the Provider's own ID for each, and gives each its UUIDv7 here.
  A unique index on the Athlete, the Provider and that ID keeps one copy of each, so the [Import](../providers/README.md#importing-history) fetching the same page twice, or running again after a reconnect, changes nothing, and an Activity already stored keeps the ID the phone has.
- **Reading.** `activitiesOf` answers every Activity of the Athlete a transaction is for, oldest first.
- **Fitness, Fatigue and Form.** They come from Training Load alone, so the app works them out from the Activities on the phone, where they open offline and move as soon as an Activity arrives.
  The model is the one Intervals.icu uses: each day, Fitness moves towards that day's total Training Load by 1 - e^(-1/42) of the gap, an exponentially weighted average over about 42 days, and Fatigue by 1 - e^(-1/7), over about 7 days.
  Both start from nothing before the Athlete's first Activity, and Form is Fitness minus Fatigue.
  While any Activity's Training Load is unknown, as after an older API, the app shows neither, since a guess would show the wrong numbers.
  Form is read by its share of Fitness, in Intervals.icu's zones: above +20% transition, +5% to +20% fresh, -10% to +5% grey zone, -30% to -10% optimal, and below -30% high risk.
  Intervals.icu publishes no page of these bounds; the fresh and optimal bands and the -30% edge are as its users and its developer give them on the [Intervals.icu forum](https://forum.intervals.icu/t/zones-of-form-in-fitness-chart/3623), with transition and grey zone the bands either side.
  The [mobile README](../../../../mobile/README.md#fitness-and-fatigue) has where the code is.
- **Updates.** `activitiesStoredAfter` answers a page of the Athlete's Activities in the order TrainWise stored them, after a position in that order, for the phone's Update.
  Since an Activity is never changed or removed, what changed since the phone last asked is what was stored after the last Activity it was given, so a page never lists a removal.
  The position keeps the storing time to the microsecond, as text, because a JavaScript `Date` drops the microseconds and a position would then repeat a row forever.
  The storing time is when its transaction began, so an Activity whose transaction began before, but committed after, one already handed out would be skipped.
  Only the Import stores one Athlete's Activities today, one page at a time, and an Import outlived by a newer Connection stops before it stores; once the Import and the nightly Sync can overlap, the order needs one that follows commits.
- **Tables.** `training.activities`, in the context's own `training` schema.
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  An Activity is recorded and read, never changed, so the API holds only `SELECT` and `INSERT` on it.
- **Across athletes.** A query across athletes sees every real Athlete's Activities and no Synthetic Athlete's, as [Looking across athletes](../../../README.md#looking-across-athletes) explains.
- **Entry points.** `index.ts` exports `recordActivities`, `recordActivitiesFrom`, `activitiesOf`, `activitiesStoredAfter` and the `Activity` type.
