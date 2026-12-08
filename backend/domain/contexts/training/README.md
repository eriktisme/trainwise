# Training

What each athlete actually did: it keeps their Activities, the sessions a device recorded, so the screens, the Training Engine and the Coach all read the same history.

An Activity belongs to one Athlete, by the Athlete's ID, and holds what a device measures: its Sport, when it started, its moving time, its distance, average heart rate and power where the device recorded them, and its Training Load.
A measure a device did not record, such as the distance of a strength session, is absent rather than zero, so an average never counts it as nothing.

- **Recording.** `recordActivities` adds the Activities the Athlete does not have yet, by their ID, and answers how many were new, so the same Activities arriving twice change nothing.
  The [simulation](../../simulation/README.md) records them this way.
- **Recording from a Provider.** `recordActivitiesFrom` stores Activities a Provider sent, with which Provider and the Provider's own ID for each, and gives each its UUIDv7 here.
  A unique index on the Athlete, the Provider and that ID keeps one copy of each, so the [Import](../providers/README.md#importing-history) fetching the same page twice, or running again after a reconnect, changes nothing, and an Activity already stored keeps the ID the phone has.
  An Activity the Provider changed, such as renamed, given another type or a recalculated load, replaces the stored one in place; one that arrives unchanged is left alone, so fetching it again sends the phone nothing.
- **Removing.** `removeActivitiesFrom` deletes the Activities a Provider deleted, by the Provider's ID for each, and keeps each one's IDs in `training.removed_activities`, so the next Update can tell the phone it went.
  Given the place in the Update a fetch began at, `recordActivitiesFrom` stores nothing removed after it, so a slow fetch never brings back what a newer webhook removed.
  `removeEveryActivityFrom` removes all of a Provider's, which [connecting another account](../providers/README.md#connecting) does in the same transaction as the new Connection, since the old account's training is not the Athlete's any more.
  A removal is one small row, kept for good, since a phone that has not asked for months must still hear of it.
- **Reading.** `activitiesOf` answers every Activity of the Athlete a transaction is for, oldest first.
- **Fitness, Fatigue and Form.** They come from Training Load alone, so the app works them out from the Activities on the phone, where they open offline and move as soon as an Activity arrives.
  The model is the one Intervals.icu uses: each day, Fitness moves towards that day's total Training Load by 1 - e^(-1/42) of the gap, an exponentially weighted average over about 42 days, and Fatigue by 1 - e^(-1/7), over about 7 days.
  Both start from nothing before the Athlete's first Activity, and Form is Fitness minus Fatigue.
  While any Activity's Training Load is unknown, as after an older API, the app shows neither, since a guess would show the wrong numbers.
  Form is read by its share of Fitness, in Intervals.icu's zones: above +20% transition, +5% to +20% fresh, -10% to +5% grey zone, -30% to -10% optimal, and below -30% high risk.
  Intervals.icu publishes no page of these bounds; the fresh and optimal bands and the -30% edge are as its users and its developer give them on the [Intervals.icu forum](https://forum.intervals.icu/t/zones-of-form-in-fitness-chart/3623), with transition and grey zone the bands either side.
  The [mobile README](../../../../mobile/README.md#fitness-and-fatigue) has where the code is.
- **Updates.** `activityChangesAfter` answers a page of what changed for the Athlete after a place in their Update: Activities added or changed, and the IDs of Activities removed, in one order.
  Every write numbers what it changed from a counter per Athlete, `training.update_counters`, in the same transaction, and the phone's cursor is the last number it was given.
  The writer takes the counter's row lock before numbering and holds it until it commits, so a second writer for the same Athlete numbers only after the first has committed, and numbers follow the order writes commit in.
  An Update that has handed out a number has therefore seen every write numbered before it, and anything that commits later gets a higher number, however long its transaction stayed open, as the Import's does across a request to Intervals.icu.
  An order by when a transaction began, which the Update used before, would skip a row whose transaction began first but committed after a later one was handed out.
  The lock is taken only once the write is ready, after any request to a Provider, and only for one Athlete, so writers for different Athletes never wait on each other.
  A row written without a number, such as by a Worker still running older code during a deploy, is numbered by the next write for that Athlete.
  Changes and removals come from one statement, so both are read from the same snapshot.
- **Tables.** `training.activities`, in the context's own `training` schema.
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on it, and `SELECT`, `INSERT` and `UPDATE` on `training.removed_activities` and `training.update_counters`, each with its own policy on `athletes.current_athlete_id()`.
- **Across athletes.** A query across athletes sees every real Athlete's Activities and no Synthetic Athlete's, as [Looking across athletes](../../../README.md#looking-across-athletes) explains.
- **Erasing.** `trainingEraser` deletes every Activity of an Athlete whose account is erased, the IDs of those removed and their place in the Update, as [erasing an account](../../erasure/README.md) describes.
- **Entry points.** `index.ts` exports `recordActivities`, `recordActivitiesFrom`, `removeActivitiesFrom`, `activitiesOf`, `activityChangesAfter` the `Activity` type and `trainingEraser`.
