# @repo/contracts

The shapes of what the TrainWise app and the API say to each other, written once so the two cannot disagree.

Each shape is a [Zod](https://zod.dev) schema, and its type has the same name.
The API checks nearly every answer with it, so a mistake fails on the server, and the app checks what it receives.
Both get their types from it, so a breaking change fails type-check on both sides.

Type-check sees only the newest app and the newest API.
A phone can run an older build for weeks, and an API can be rolled back, so most of the rules here are about the two not being the same age.

## Where to start

Each shape's comments say what it holds.

| To change                                                  | Start at                                     | Its rules                                                                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| What an Update brings                                      | `src/updates.ts`                             | [Updates](#updates)                                                                                                                              |
| What the Athlete can change on the phone                   | `src/commands.ts`                            | [Commands](#commands)                                                                                                                            |
| The Season Plan, Proposals, pain and changing a Workout    | `src/season-plans.ts` and `src/proposals.ts` | [Planning](../../backend/domain/contexts/planning/README.md)                                                                                     |
| Goal Events, Forecasts, Race Weeks and the Weekly Review   | `src/goal-events.ts` and `src/forecasts.ts`  | [Planning](../../backend/domain/contexts/planning/README.md) and the [Training Engine](../../backend/domain/engine/README.md)                    |
| Activities, their Matches and Activity Questions           | `src/activities.ts`                          | [Training](../../backend/domain/contexts/training/README.md)                                                                                     |
| Readiness, Wellness and Check-ins                          | `src/readiness.ts`                           | [Wellness](../../backend/domain/contexts/wellness/README.md)                                                                                     |
| The Athlete, their consents, time off, Sports and settings | `src/athletes.ts`                            | [Athletes](../../backend/domain/contexts/athletes/README.md), and [erasing an account](../../backend/domain/erasure/README.md)                   |
| Whether the Athlete has access                             | `src/entitlements.ts`                        | [Athletes](../../backend/domain/contexts/athletes/README.md#entitlements)                                                                        |
| The Coach, its cards, Insights and Workout Reviews         | `src/coach.ts`                               | [Coaching](../../backend/domain/contexts/coaching/README.md)                                                                                     |
| Connecting Intervals.icu and Hevy, and what was sent there | `src/providers.ts`                           | [Providers](../../backend/domain/contexts/providers/README.md)                                                                                   |
| What the support console asks the backend                  | `src/console.ts`                             | [The console](../../backend/README.md#the-console-one-athlete-at-a-time)                                                                         |
| The app's feature flags                                    | `src/flags.ts`                               | [The app's feature flags](../../backend/README.md#the-apps-feature-flags)                                                                        |
| How a number, a date or a fuelling step reads              | `src/format.ts` and `src/fuelling.ts`        | [Numbers and dates](../../mobile/README.md#numbers-and-dates) and [Fuelling a Workout](../../backend/domain/engine/README.md#fuelling-a-workout) |
| What a log line or crash report may say about an error     | `src/error-identity.ts`                      | [The privacy page](../../docs/getting-started/privacy.mdx#when-something-goes-wrong), whose promise the servers and the app both keep with it    |

## Changing a shape

These hold for every shape a phone reads or sends.
The console's shapes may change freely, since both its sides ship in one deploy and no phone reads them; of those, only what the browser sends is a schema.
[The Export](#the-export) has a version instead.

- **Never rename or remove a field, a Command or a word already in use.** An installed app still sends it, or reads it.
  So `setTrackingChoice` is still accepted though nothing is kept from it, and `chooseWorkoutOption` still works for older phones.
- **A new field in an answer is optional or has a default**, since an API older than it leaves it out.
  An older app drops a field it does not name.
- **A new field in a Command is optional, and left out it keeps what is stored**, so an older phone never clears what it does not know.
  Tests: `keeps a course when an older phone leaves it out` and `keeps the Strength Focus when a choice names none, as an older app sends`.
- **A word that may grow is open text, not a closed list.** The Training Engine's reasons, kinds and measures are short strings, and the phone skips or names plainly one it has no words for.
  In a closed list, one new word would make an older phone refuse the whole answer.
- **A new word in a closed list an Update carries goes only to a phone that asks for it.** Gear time off is one, asked for with `STILL_POSSIBLE_PARAMETER`.
  Test: `reaches a phone that asks for it, and an older phone gets what it can read`.
- **What one phone cannot read must not stop its Updates.** The API checks each Proposal, Workout's options, Race Week, Forecast, Insight, race result, Threshold Proposal and the Weekly Review on its own, and leaves out and logs one that breaks its shape.
  One bad Activity or Coach turn still fails the whole page.
- **The API sends codes and numbers, and the phone words them.**
  Only what is said in a Conversation with the Coach and a refusal's `message` come as sentences.
- **Health data travels as closed choices**, never in the Athlete's own words: time off, Pain Reports, Check-ins and answers about an Activity.
  Test: `holds only its ID, type, dates and restriction, whatever else is sent`.
- **Times are ISO 8601 in UTC, and days are `YYYY-MM-DD` with no time.** A day is the Athlete's own unless its comment says otherwise, as a Goal Event's is the day where it is held.
- **TrainWise's own IDs are UUIDs, and a record the app makes gets its ID on the phone**, as [`backend/AGENTS.md`](../../backend/AGENTS.md) says.
- **Names come from [`GLOSSARY.md`](../../GLOSSARY.md).**

Some code is here so the phone and the server agree, rather than because it travels, such as `ZONE_KIND_OF_INTENSITY`, `WEEK_REASONS_FOR_PHONE` and the examples of approving a Draft that the specs of both sides check.
`painEasings` is the phone's copy of the engine's rule, so change both together.
Test: `matches the copy the phone words its advice from, in @repo/contracts`.

## Updates

The app keeps its own copy of the Athlete's data, so it opens with no signal.
An [Update](../../GLOSSARY.md) asks `GET /v1/updates` what changed since the last one, a page at a time.

- **The cursor is the API's alone.** The phone stores it with the page's records in one transaction and sends it back unread, so a phone that loses signal carries on from the last page it stored.
  So a repeated cursor must answer the same changes or later ones, never fewer.
- **An older API's cursor starts again from the beginning**, and so, once, does the phone when the API cannot read its cursor, since getting everything again loses nothing.
  Tests: `starts a phone holding an older API's cursor from the beginning, rather than stopping its Updates` and `starts over from the beginning when the API cannot read its cursor`.
- **Only Activities and Coach turns follow the cursor.**
  A phone from before Coach turns does not ask for them, and its cursor keeps its place among them, so once updated it gets every one.
- **Everything else comes whole and replaces what the phone has.** Anything missing from it is gone, so nothing needs a list of removed IDs, which would only grow, and a reinstalled phone has it all after one Update.
  Two large ones, the Season Plans and the Exercise List, are left out while the phone names the copy TrainWise holds.
- **What is small comes on every page, and what is long or costs the API work only on the last**, the one with `hasMore` false, so an Update of many pages works it out once.
  Threshold Proposals come as soon as no more Activities wait, even while Coach turns still page.
- **A field left out of a page means unchanged, and null or empty means there is none.** So an older API that leaves one out never clears it from the phone.
  A record inside a page always comes in full, so what is left out of one reads as unknown or as its default.
  Test: `keeps them when an older API says nothing about them`.
- **A set that comes whole must stay small.** Goal Events do because an Athlete may have at most 100.
  Should that limit rise much, move them to the cursor, with the time each last changed.
- **A 429 is not a failure.** The phone asks again later and shows nothing.
  Test: `shows no failure when the API only asks it to slow down`.

### Season Plans

A season as both the current plan and the Draft may take at most 100 KB gzipped, as it crosses the network.
On 23 December 2026 the largest of the engine's golden seasons took 21 KB, and one stretched to a year 32 KB; `season-plans.spec.ts` in `backend/workers/api/src/` builds both and holds the budget.
That is too much to send every few seconds during an Import.

- **Sent once.** A Version never changes once drafted, so the phone names the IDs it holds, as `heldSeasonPlans` writes them, and the API leaves the Season Plans out while they match.
- **Raise `SEASON_PLAN_FORMAT` whenever a Version gains a field or the API sends more of it.** Otherwise a phone holding that Version never gets the new part.
- **Each side knows its own format.** The phone keeps a Version's as the lower of the one it came in and its own, since its build drops newer fields, and counts one that came without as 0.
  It then names the lowest it holds and the newest it knows.
  The API sends the Versions again unless the one held is the lower of the phone's newest and its own.
- **So a new part arrives once, whichever side ships first.** With the API at 6 and the app at 5, the phone keeps 5 and nothing is sent again; once the app is at 6, they come once more.
  An API rolled back sends its own shape again.
  A phone from before formats names none and is matched by IDs alone, since it would drop the new field anyway.
  Test: `sends a held Version again once the phone keeps the format the API sends, and never while it cannot`.
- **What Workouts share is sent once, and named by its place in the list**: steps, targets, lists of Exercises and reasons.
  A Proposal has lists of its own, and calls its Workouts' reasons `workoutReasons`, since its `reasons` say why it was made.
- **The first targets for a Sport and intensity are those of the last Workouts.** A phone from before a step could name its own reads only the first, so it is right for all but the few planned under another Threshold.
  Test: `gives a run kept from a Version with an older Threshold its own paces, and an older phone the new ones of every later run`.
- **Reasons an older engine gave wrongly, or too thinly, stay on the server**, as `season-plans.ts` in the API says beside each version, and the phone then says less.
  The codes themselves are in `reasons.ts` in the engine.

## Commands

An Update brings TrainWise's changes to the phone; a [Command](../../GLOSSARY.md) carries one change the Athlete made the other way.
The app shows the change at once and keeps its Command in an outbox until it has signal, so one can arrive weeks later, from a build long replaced.

- **Sending again is always safe.** The API answers a Command it knows as it did before, and changes nothing.
  It forgets only one refused as `unknown command`, or refused for now, but the phone takes every refused change off the screen and never sends it again.
- **Order holds.** `POST /v1/commands` handles Commands in the order they were made and stops at the first that fails with an error, so fewer answers than Commands means the rest wait to be sent again.
  Test: `that fails keeps those before it and stops those after it, so order holds`.
- **A late change from one phone never overwrites a newer one from another.** [`sync`](../../backend/domain/contexts/sync/README.md#two-phones) says how.
- **A change to a record carries all of it as it should be from now on**, not what to edit.
  `setCoachSettings`, `recordCheckIn` and `hideBests` carry only the part that changed.
- **A refusal has a `reason` for code, which never changes once used, and a `message` the app shows as it is.**
- **What a Command changes must come back in the next Update.** The phone shows an accepted change itself only until the first Update that starts afterwards is complete, as [the app](../../mobile/README.md#what-screens-show) describes; one that Update does not bring would vanish from the screen.
  Test: `keeps an accepted change until the next Update brings the same result`.
- **A new Command** follows [the steps in `sync`](../../backend/domain/contexts/sync/README.md#adding-a-command), and its API is deployed before the app that sends it, since a refused one is lost.

## The Export

`AthleteExport` is the Athlete's own copy of their training story for a range of Weeks, the [Export](../../GLOSSARY.md), which `GET /v1/export` answers.

- **It has a version, `EXPORT_VERSION`.** Scripts the app never ships read it, so a change one could trip on makes a new version rather than an optional field.
- **Every engine word is open text**, so an engine with a new one still makes a valid Export.
- **An Export Token opens it and nothing else**, as [the backend](../../backend/README.md#export-tokens) describes, and only the answer that makes the token carries it.

## Limits

The numbers an athlete notices that are held here, each changed only together with its constant.
All of them are defaults, not the owner's choices.

| What                                    | Limit                                         | Held by                                                        |
| --------------------------------------- | --------------------------------------------- | -------------------------------------------------------------- |
| One message to the Coach                | 4,000 characters                              | `COACH_MESSAGE_LIMIT`                                          |
| How long an Export Token lasts          | 90 days from when it was made or renewed      | `EXPORT_TOKEN_DAYS`                                            |
| How far back a Forecast's history goes  | 104 weeks                                     | `MOST_FORECAST_WEEKS`, here and in planning                    |
| How far back a Threshold's history goes | The newest 200 changes, of all Thresholds     | `MOST_THRESHOLD_CHANGES`                                       |
| The longest Goal Event                  | 2,000 km, 100 km of climbing, a 14-day Target | `LONGEST_METERS`, `MOST_CLIMBING_METERS` and `LONGEST_SECONDS` |

## Owner choices

- The Fuelling Checklist's ticks stay on the phone, so no Command or Update carries them, since they matter for one week and are not training data (#183, `fuellingTicks`).
