# Planning

What each athlete is training for: it keeps their Goal Events, the dated occasions such as a marathon or a long sportive that the rest of their training is planned backwards from.
Later it also holds the Season Plan built from them.

A Goal Event belongs to one Athlete, by the Athlete's ID, and holds its name, its date, its Sport, its distance, its Priority and its Targets, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names them.
The app sends each change as a Command, `addGoalEvent`, `changeGoalEvent` or `removeGoalEvent`, through [the `sync` context](../sync/README.md), which accepts it or refuses it with a reason; the payloads are in [`@repo/contracts`](../../../../packages/contracts/README.md#goal-events).

## The rules

- **More than one A.** An Athlete may have several Goal Events with Priority A, such as a spring and an autumn marathon.
  Priority says which one wins when two compete for the same training, and when two A Goal Events do, the Season Plan has to say so and show the trade-off, rather than the Athlete being stopped from adding the second.
- **No date in the past.** A Goal Event is refused when its date had already passed everywhere on Earth when the Athlete made the change, since no training can lead to it, and such a date is most likely a slip of the year.
  The API does not know where the Athlete is, so it accepts any date that was still today in the time zone furthest behind UTC, twelve hours behind it.
  It judges by when the Command was made on the phone, so a change made offline is not refused for arriving late; a phone clock ahead of the API's never counts, so the earlier of the two decides.
  A phone may hold a change offline for at most 90 days, the longest TrainWise supports, so a phone clock set further back than that counts only as 90 days ago.
  A change keeps a date that has since passed, so the Athlete can still correct the name or the Target of a Goal Event that is over; it is refused only when it moves the date into the past.
- **Targets.** Every Goal Event has a minimum Target, and may have a stretch Target, as the glossary says.
  A Target is either simply finishing, or finishing within a time, in whole seconds.
  A minimum Target of simply finishing is what the app sends when the Athlete has no time in mind.
  A stretch Target must be harder than the minimum, so it is always a time, and faster than the minimum when that is a time too; otherwise it is refused.
  Other kinds of Target, such as a pace, a power or a place, are left out until a Goal Event needs one.
- **Sports.** A Goal Event is in running or cycling, the endurance Sports; strength and mobility have no Goal Events to train towards.
- **Changing.** A change replaces every detail of the Goal Event with the ones it carries.
  A field added to the payload later is optional, so a change from an older app that leaves it out keeps the stored value rather than clearing it; none exists yet.
- **Values no real Goal Event has.** The payload refuses a distance over 2,000 km, a Target over 14 days, a name with control characters and a date outside 2000 to 2999, as `invalid payload`, so nothing that reaches the database fails to fit it.
- **At most 100.** An Athlete may have 100 Goal Events that are not removed; an add past that is refused as `too many goal events`.
  No real season has that many, and the cap keeps every Update able to carry them all.
- **Removing.** A removed Goal Event is marked removed, never deleted, and no read shows it.
  It stays so that a repeated add, which the app sends again whenever it did not hear the answer, finds it and cannot bring it back.
  It cannot be changed afterwards, and removing it again is accepted and changes nothing.

## Sending a Command twice

The app makes a Goal Event's ID, a UUIDv7, on the phone, so every Command names it, and one that arrives twice changes nothing the second time, even before the ledger answers it.

- `addGoalEvent` accepts a Goal Event whose ID the Athlete already has, removed or not, and keeps what was stored, even when its date has passed since.
  An ID another Athlete has taken is refused as `already exists`, so the phone never shows a Goal Event the API did not keep.
- `changeGoalEvent` sends every detail, so a repeat writes the same values again.
- `removeGoalEvent` accepts a Goal Event that is already removed.

The ledger of handled Commands in the `sync` context only stops the same Command running twice.
It does not order changes from different phones: a change made on one phone that arrives after a newer one made on another overwrites it.
For now TrainWise assumes one phone per Athlete, whose outbox sends its Commands in the order they were made.

## Where things are

- **Use cases.** `addGoalEvent`, `changeGoalEvent` and `removeGoalEvent`, in `app/goal-events.ts`, each answering accepted, or refused with one of `goal event in the past`, `stretch target not harder`, `goal event not found`, `goal event removed` or `too many goal events`, and a sentence for the Athlete.
  A Goal Event another Athlete owns is `goal event not found`, the same as one that does not exist.
  `index.ts` exports them as `planningCommands`, the handlers the API's registry runs in each Command's transaction.
- **Reading.** `goalEventsOf` answers the Athlete's Goal Events that are not removed, soonest first.
  An Update sends them all on every page, and the phone replaces its own with them, so a removed one simply drops out.
- **Tables.** `planning.goal_events`, in the context's own `planning` schema, under [row-level security](../../../README.md#row-level-security).
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  The API may read and add a Goal Event, and update its details and when it was removed, but never delete one or change its ID, Athlete or creation time.
  No query across athletes reads Goal Events yet, so `trainwise_jobs` holds nothing on the table.
- **Entry points.** `index.ts` exports `planningCommands`, each of its three handlers, `goalEventsOf` and the `GoalEvent` type.
