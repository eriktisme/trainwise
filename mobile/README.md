# Mobile

The TrainWise app, for iOS and Android.

It shows an athlete what to train today and why, what they did, and what waits for their answer, and it keeps working with no signal.
What each word means is in [`GLOSSARY.md`](../GLOSSARY.md).

It is an Expo app: React Native, with Expo Router turning each file in `src/app` into a screen, and Uniwind compiling Tailwind classes into native styles.
It runs as a development build rather than in Expo Go, because the native modules TrainWise needs, such as Apple Health and Clerk's sign-in screens, are not in Expo Go.

## Where to start

What each screen says and does is in its code, comments and specs; this README has how to run the app, and the rules no single file says.

| To change                                         | Start at                                                  | Its rules                                                                               |
| ------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| A screen                                          | `src/app`, one file per route and nothing else            | [Building a screen](#building-a-screen)                                                 |
| What a building block looks like, or how it moves | `src/ui`                                                  | [How the app feels](#how-the-app-feels)                                                 |
| What the phone keeps                              | `src/db`                                                  | [Changing the tables](#changing-the-tables)                                             |
| How the phone gets what changed                   | `src/update`                                              | [Updates](#updates)                                                                     |
| What a change the athlete makes does              | `src/outbox`                                              | [Sending changes](#sending-changes)                                                     |
| A feature's logic and words                       | Its folder in `src`, beside its specs, such as `src/plan` | [What the athlete sees, and why](#what-the-athlete-sees-and-why)                        |
| What goes to PostHog or Sentry                    | `src/product-events` and `src/crash-reports`              | [Product events](#product-events-and-feature-flags) and [Crash reports](#crash-reports) |
| The end-to-end flows                              | `maestro`                                                 | [Testing](#testing)                                                                     |
| The app's name, permissions and native set-up     | `app.config.ts`                                           | [Running it](#running-it)                                                               |

## Running it

You need Xcode for iOS or Android Studio for Android, and the backend running, as [`backend/README.md`](../backend/README.md#running-it) describes.

```bash
pnpm --filter mobile ios       # builds a development build and opens it in the iOS simulator
pnpm --filter mobile android   # the same on an Android emulator
pnpm --filter mobile start     # only the bundler, for a development build already installed
pnpm --filter mobile e2e       # the Maestro flows, with the app on a simulator and the backend running
```

`ios` and `android` first write the native project from `app.config.ts`, so a build always carries the current icon, permission texts and config plugins.
The icons are rendered from the brand package's SVGs with `pnpm --filter mobile icons`, so change the mark there rather than editing a PNG.

Buying the subscription on the simulator is in [its own README](src/subscription/README.md).

### On your own iPhone

A development build goes on your own iPhone with a free Apple ID, so you can use TrainWise in real training before it is in the App Store.
Apple lets a build signed this way run for 7 days, so you reinstall it once a week.

Once, on the Mac and the phone:

1. In Xcode, open Settings, then Apple Accounts, add your Apple ID, select its Personal Team, choose Manage Certificates, and add an Apple Development certificate.
2. Plug the iPhone into the Mac, unlock it and tap Trust.
3. On the iPhone, open Settings, Privacy & Security, Developer Mode, turn it on and restart.
   The switch only appears once the phone has been connected to Xcode.

Then, on a Wi-Fi network you trust, with the phone plugged in and on the same network:

```bash
pnpm env:start backend --lan        # the local API also listens on the Mac's network address
pnpm --filter mobile ios --device   # pick the iPhone from the list, and the Personal Team if asked
```

- **`--lan` is for a network you trust.** While it is on, anyone on the same Wi-Fi can reach your local API, so never use it on a shared network.
  The database stays on the Mac only, and the next start without `--lan` puts the API back on the Mac alone, with the same data.
- **The first time**, iOS will not open an app from a developer it does not know: open Settings, General, VPN & Device Management, and trust your Apple ID.
  Allow TrainWise to find devices on your local network, which is how it reaches the bundler and the API on the Mac.
- **Google sign-in, once it is turned on, fails on the phone but works on the simulator**: set the app's App ID Prefix on Clerk's Native applications page to your Personal Team's ID, which the build prints as it signs.
- **Another Wi-Fi network** changes the Mac's address, and the app learns the API's address once, when the bundler starts, so stop the bundler and start it again.
- **Each week**, when the app stops opening, run `pnpm --filter mobile exec expo prebuild --clean --platform ios` and build again.
  That regenerates the native project without a team, because Expo only lets Xcode renew the expired profile then; for the same reason, leave `ios.appleTeamId` unset while signing with a free Apple ID.

A free Apple ID cannot use TestFlight, the App Store, Sign in with Apple or push notifications, according to Apple's [supported capabilities](https://developer.apple.com/help/account/reference/supported-capabilities-ios), and signs up to 3 devices.
HealthKit is available to it.

A development build needs the bundler on the Mac, so it stops working once you leave the house.
A Release build carries its JavaScript inside the app and talks to the production API and Clerk instance:

```bash
EXPO_PUBLIC_API_URL=https://api.trainwise.dev \
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=<the production publishable key, pk_live_...> \
pnpm --filter mobile ios --device "<your iPhone's name>" --configuration Release
```

Name the iPhone, because the list to pick it from only appears in an interactive terminal.
Installing either build replaces the other.

## Settings

The app reads these at build time, from the environment or `mobile/.env`, which git ignores.
`mobile/.envrc.example` fills the same values from 1Password instead, and says how to use it.
[`backend/first_deploy.md`](../backend/first_deploy.md) says where each value is kept.

| Variable                                 | What it is                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`      | The Clerk instance people sign in to; required, the app will not start without it     |
| `EXPO_PUBLIC_API_URL`                    | Overrides the API; an EAS build uses `api.trainwise.dev`, development the local API   |
| `EXPO_PUBLIC_SENTRY_DSN`                 | Where crashes are reported; without it, nothing is sent                               |
| `EXPO_PUBLIC_POSTHOG_KEY`                | The PostHog EU project's key; without it, PostHog stays off and every flag is off     |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY`         | RevenueCat's public SDK key; without it, a Release build shows no prices              |
| `EXPO_PUBLIC_APP_STORE_ID`               | The app's number in the App Store; without it, nobody buys the waitlist's offer       |
| `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY` | `1` lets iOS wake the app for new Apple Health data; only with a paid Apple team      |
| `SENTRY_ORG`, `SENTRY_PROJECT`           | Where an EAS build uploads source maps                                                |
| `SENTRY_AUTH_TOKEN`                      | The token for that upload, kept as an EAS secret; without it a build skips the upload |

`mobile/.env` never reaches EAS, so a value an EAS build needs is set there as an EAS environment variable.

## Signing in

People sign in with Clerk's native screens, which offer what the Clerk dashboard enables: only email today.
The Clerk instance needs, once, its Native API turned on and the app registered as `dev.trainwise.app`.
Anyone signed out sees only the sign-in screen, so no signed-in screen checks for itself.

Sign in with Apple is off until there is an Apple Developer team, since its entitlement needs a signed build, even on the simulator.
To turn it on, set `ios.appleTeamId` and remove `appleSignIn: false` from the Clerk plugin in `app.config.ts`; the App Store requires it beside Google.

## Working offline

TrainWise is opened at a trailhead or in a basement gym, so every screen reads from a database on the phone, and shows what the phone last had when there is no signal.
Nothing the athlete enters waits on the network to save, except what only the server can do: [deleting the account](#deleting-an-account), [the Export](#exporting-your-data), connecting a Provider, asking the Coach and exploring a what-if.

Each signed-in person has a database file of their own.
Signing out closes the file and stops all work tied to it, but keeps it, so the changes still waiting send once the same person signs in again.
Tie any new work that runs for a person to their database with `onClose`, so it stops then too.

### Updates

The app fills its database with an Update, asking the API for what changed since the last one, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
One runs once the database is ready, each time the app comes to the front, when a person pulls a screen down, and while the app is closed whenever the system wakes it.

- **Whole lists are replaced, never merged**, so one removed elsewhere drops out, but a page that lacks a list leaves the phone's copy alone.
  Test: `leaves the Goal Events alone when an Update page has none, as from an older API`.
- **The athlete is told only when it matters.** While all is well there is no spinner and no "Updated at" line.
  The line under a tab's bar speaks when the phone is offline, an Update failed or changes are still saving, and it says when it last updated only after a pull to refresh.
- **Words newer than the build are skipped.** The server may send a reason, a question or a kind this build has no words for, and the app leaves it out rather than failing or showing a code.
  A Restriction it does not know counts as the strictest.
  Tests: `adds a line for a reason it has no words for, and skips a part it does not know` and `a stricter restriction asks again, and so does one this build has no word for`.
- **One Insight has no words yet**: that two Weeks went well over plan, `weeks-over-plan`, so only its Proposal of more Availability shows.

### Sending changes

A change the athlete makes is saved as a Command: the change as the API understands it, named in [`@repo/contracts`](../packages/contracts/README.md#commands), with an ID made on the phone.
Saving applies it to the phone's own tables, where it shows straight away, and adds it to the outbox in the same transaction.

- **The outbox goes before each Update**, so that Update already brings what TrainWise made of the changes.
- **In order, one send at a time.** A Command sent twice is harmless, because the API remembers every Command ID it has answered.
- **A refused change disappears from the screen**, and "A change was not saved" says why until the athlete dismisses it.
  An answer to an Activity's question that came too late is said on the Activity instead, since nothing else changes.
- **A change that keeps failing blocks those behind it**, so after a few tries the app says "A change could not be sent", with how many wait and Discard to let it go.
  No signal never counts as a try.
  Test: `shows the first Command as stuck after 5 failed sends, never counting no signal`.

### What screens show

A table a Command can change comes in two: the one screens read, and a confirmed copy holding only what TrainWise sent in Updates.
What screens show is always the confirmed copy with every Command TrainWise has not yet confirmed applied on top, in the order the athlete made them.
It is rebuilt in the same transaction as whatever changed the picture: an Update page, a refusal, or discarding a stuck change.
So a refused change disappears, an Update never overwrites a change still waiting, and an accepted change stays until TrainWise's own version replaces it.

A direct write to such a table is therefore lost at the next rebuild; change it only through a Command.
A confirmed copy per table was chosen over a confirmed value per row because rebuilding is then plain SQL, the same for every table, and a screen's queries never change.

### Adding a Command to the app

Once the API has the Command, as [the sync context](../backend/domain/contexts/sync/README.md#adding-a-command) shows:

1. **The apply**, in `src/outbox/commands.ts`: what the Command does to the phone's tables, written so running it again over the same rows gives the same result.
   Type-check fails while a Command has none.
2. **The tables**, if the Command changes a table no Command has changed before: give it a confirmed copy, have Updates write into the copy, add the pair to the list the rebuild replays, and copy the rows over in the migration.
3. **The screen** saves it:

   ```ts
   saveChange(db, {
     name: 'addGoalEvent',
     payload: { id: newId(), name, on, priority },
   })
   ```

4. **Optional, what the phone remembers** once the Command is accepted or discarded, only for something no Update brings back, as the Apple Health summaries do.

A development build has a screen at `trainwise://changes` that saves local-only test Commands, to try the outbox or ask the local API for a Proposal without a real change.

### Changing the tables

1. Change `src/db/schema.ts`.
2. `pnpm --filter mobile exec drizzle-kit generate --name <what-changed>` writes the SQL and bundles it into the app.
3. Read the SQL, and commit it with the schema.

The app runs any migration the phone has not had before the first screen opens.

- **A migration that has shipped is never edited**: add a new one, since a phone can run an older build for weeks and then jump several versions.
- **When a build starts keeping something the stored rows lack**, its migration sets `update_state`'s `cursor` to `NULL`, so the next Update sends those rows again, rather than leaving old rows half filled.
  Test: `asks for the Versions it held again, so the next Update brings what they lacked`.
- **A Season Plan Version needs no such migration**: raise `SEASON_PLAN_FORMAT` in the contracts package when a Version gains a field, as [the contract](../packages/contracts/README.md#season-plans) describes.
- **Empty a whole table only through `clearTable`**, or screens go on showing its rows.

## State and effects

The app never calls React's `useState`, `useEffect`, `useLayoutEffect` or `useInsertionEffect`, and lint fails on any use of them, inline disables included.
What a person sees comes from the phone's database, so there is one source of truth and every screen showing the same thing agrees.
A copy held in `useState`, kept up to date by an effect, drifts from the database as soon as anything else, such as an Update, writes to it.
Each need has its own tool instead:

| Need                                        | Use                                                         |
| ------------------------------------------- | ----------------------------------------------------------- |
| Data a screen shows when it opens           | The phone database, or `use()` on a promise in `<Suspense>` |
| Something a person does, such as a check-in | `useActionState`                                            |
| A source outside the app, such as a setting | `useSyncExternalStore`                                      |
| Setting up a native view                    | A ref callback that returns its cleanup                     |
| A value worked out from others              | Computed in render                                          |

The React Compiler is on, so a derived value or a function passed down needs no `useMemo` or `useCallback`.

## Setup and connections

Setup's steps are in `src/setup/steps.ts`, and `src/providers/connected-stack.tsx` decides which one an athlete must still do.
A step that asks for something the athlete may have saved before waits for the phone's first Update, so a reinstalled or second phone never offers an empty form over it.
Offline a form can still be filled in, and says that saving replaces what was saved before.

### Consents

Before TrainWise reads anything about the athlete, sends anything to Anthropic or tells PostHog how they use the app, they say yes to it.
The server keeps each answer, with when it was given and to which words, as [the `athletes` context](../backend/domain/contexts/athletes/README.md#consents) describes.

- **Health data is Setup's first step**, and nothing else opens until the athlete agrees.
  I agree is a filled button, since TrainWise cannot plan without the data.
  It cannot be taken back on its own: deleting the account withdraws it, and Privacy says so.
- **App use is Setup's last step.** Don't allow and Allow weigh the same, with nothing chosen, an exception to one filled button per screen, because EU guidance treats a highlighted accept as pressure.
  It is never asked again after either answer.
- **The Coach is asked about on its own tab**, since an athlete may use TrainWise without it, and its two answers weigh the same too.
- **Privacy shows each answer.** A row there may promise only what is built.

### Connections

- **The phone never holds a token** of Intervals.icu or Hevy.
  Connecting opens the Provider in the system's sign-in sheet, and the API finishes it on the server, as [`providers`](../backend/domain/contexts/providers/README.md) describes.
- **Every Activity comes from Intervals.icu**, so an athlete who has not connected it sees only the connect screen.
  A Synthetic Athlete is never held there, nor is anyone without an answer from the API, such as with no signal, or whose Connection Intervals.icu stopped accepting.
- **Hevy is optional**, so setup offers it only to an athlete who chose strength.
- **A Threshold or Zone is changed only at Intervals.icu**, as [`athletes`](../backend/domain/contexts/athletes/README.md#thresholds-and-zones) explains, so wherever the app shows one, a tap opens Intervals.icu's settings.
  Accepting a new Threshold changes nothing in TrainWise either: the app says to set it there, and the next Sync brings it in.
- **Locally** the API talks to a fake Intervals.icu, whose consent page has Approve and Deny, so connecting needs no account anywhere.

### Apple Health

An athlete whose watch does not reach Intervals.icu, such as an Apple Watch, still gets Readiness from what their iPhone holds.
Apple Health can be read only on the phone, so the app reads it and sends one summary a day of each measure, never the raw samples, as [the `wellness` context](../backend/domain/contexts/wellness/README.md#wellness-from-the-phone) takes them.

- **Nothing asks at sign-in.** iOS's own sheet asks the moment the athlete taps to turn it on, so the question means something.
- **iOS never says what the athlete refused**, so the screen tells what arrived rather than guessing.
- **Waking the app for new data** needs an entitlement a free Apple ID cannot sign, so it is on only in a build made with `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY=1`.
  Without it the app reads Apple Health when it opens.

A simulator has the Health app, so add sample data there to try it.

### Time off

The form says what the plan will do before saving, such as "No running from 3 to 17 March. Easy cycling only, up to 45 minutes a day."
The phone cannot run the Training Engine, so `src/time-off/preview.ts` writes those words from [its rules](../backend/domain/engine/README.md#interruptions-and-restrictions), and a change to the engine's rules is a change there too.

## What the athlete sees, and why

What each screen shows, and its words, are in its feature's folder; these are the rules that span them.

- **The bell counts exactly what Waiting for you shows**, so the athlete knows from any tab whether there is something to do.
- **Home answers one question, what to do today.**
  What only matters for now, such as race week, the race recap, history arriving or today's Check-in, comes before today's Workout while it matters.
  Home and the Plan tab find today by the phone's own calendar day, so the two never disagree.
- **A screen that reads Activities has four states before there is data**: loading, no signal, an error with Try again, or empty.
  Once the phone holds Activities it shows them, whatever the signal.

### Rules the phone shares with the server

The phone works some things out itself, so they open with no signal and change at once.
Each follows the server's rule, and the two change together.

| What the phone works out                                            | Whose rule it is                                                                                                                                          | On the phone                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| What accepting a Draft leaves of the days already begun             | [Planning's](../backend/domain/contexts/planning/README.md), on examples the specs of both sides check                                                    | `src/plan/kept-days.ts`             |
| What a Pain Report rules out                                        | The [Training Engine's](../backend/domain/engine/README.md), from a copy in [`@repo/contracts`](../packages/contracts/README.md) the engine's tests check | `src/pain/advice.ts`                |
| Which exercise changes and marks are allowed                        | [`@repo/strength`](../packages/strength/README.md), which both sides call                                                                                 | `src/strength`                      |
| How planned and done time split between easy, steady and hard       | [Training's](../backend/domain/contexts/training/README.md#time-in-zones), by `ZONE_KIND_OF_INTENSITY`                                                    | `src/progress/easy-and-hard.ts`     |
| When a best is new, and which are past what any person has done     | The [Training Engine's](../backend/domain/engine/README.md#noticing-what-the-athlete-should-know), whose limits are written again here                    | `src/progress/bests.ts`             |
| What a form refuses, such as a Goal Event, Availability or time off | The context that keeps it, so the form says what is missing before TrainWise would refuse it                                                              | Each form's `rules.ts` or `form.ts` |

Changing a Workout by hand is the other way round: the server checks, and the phone only reads.
Each Update brings the days each Workout may go to and the rules every other day would break, so the phone needs no Training Engine.

### The plan and its Proposals

- **Accepting a Draft works offline, and usually nothing moves when the Update brings the Version TrainWise made.**
  Something can still move in four cases.
  An approval still unsent past midnight keeps the day before until the next Update.
  A phone that has crossed time zones since it last reached TrainWise may keep a different day.
  An Activity TrainWise has but the phone has not yet received counts on TrainWise only.
  And a Draft that starts before the plan it was made from leaves an earlier day to the Draft.
- **Only what was drafted against the current plan can be accepted.** Otherwise the card says why, in words that never claim more than TrainWise will do.
- **Waiting is not refused.** While another approval has not reached TrainWise, a Proposal or Draft it would replace says it waits, since TrainWise still accepts it if it refuses the other.
  Test: `accepted offline keeps another one waiting, as TrainWise refuses one drafted before the Version it makes`.
- **A Week lighter than planned is said without blame**, with "Nothing carries over, so there is nothing to make up".
  That holds because the Training Engine moves a missed session only to a later day of its own Week.

### Pain

When something hurts, the athlete says so in a few taps, and TrainWise eases the coming days rather than letting them train through it, as section 7 of [`PRODUCT.md`](../PRODUCT.md) asks under Medical boundaries.

- **Closed choices, nothing chosen for them**, asked the same way everywhere: where it hurts, how much and whether it changes how they move, never what it is.
- **Advice at once, in fixed words that name no condition**, so it shows with no signal.
  Severe pain, pain that changes how they move and pain in the chest lead with Stop training, and see a professional; chest pain adds when to call the emergency number.
- **Never "nothing needs to change".** When no Proposal comes for a report, the app says to keep to the advice whatever the plan shows, since it cannot tell nothing to ease from a plan that could not be changed.
- **In a race week, pain asks first.** With pain whose Restriction covers the race, the screen asks whether the athlete still races before any pacing shows, then shows the minimum Target only, so nothing nudges them towards a faster time.
- **A turn of the Coach that ends without an answer still says what to do in pain**, since the athlete may have asked about chest pain.
  The same fixed words show wherever no signal or this month's limit keeps them from asking.
  They always show, rather than being guessed from what the athlete wrote.

### Readiness, Forecasts and races

- **Readiness is one of three words, never a score**, and nothing that looks like a medical reading or a grade.
  Nothing ever names an illness.
- **A Forecast is always a range with how sure TrainWise is**, in words such as "likely between" and never "you will".
  With no range it says why, rather than guess.
- **Some answers stay on the phone only**, such as the Fuelling Checklist's ticks, which matter for one week and are not training data, the answer to racing with pain, and a draft Pain Report declined.

### Insights

An Insight is something TrainWise noticed that the athlete should know before they ask; the server raises each one, as the [coaching README](../backend/domain/contexts/coaching/README.md) describes.

- **One that suggests a Proposal still waiting rides on that Proposal's card** and shares its Notification.
  Every other one is a row of its own in Waiting for you.
  A big Win notifies once, and a small one never does, but waits for the Weekly Review.
- **A Win about a Forecast or a new best opens that Progress section**, whose link back then reads Waiting for you.
  While the flag of Bests is off its Win still shows, since the good news stands on its own, but without the link.

### The Coach

The Coach tab is where the athlete talks to the Coach, as the [coaching context](../backend/domain/contexts/coaching/README.md) describes, with a new Conversation per question.

- **It says it is an AI**, beside the tab's title and on each of its answers.
- **Nothing goes to Anthropic until the athlete turns it on.** Turning it on reaches TrainWise before the next message, which waits for it, and TrainWise refuses everything the Coach would do until then, as [Coach consent](../backend/domain/contexts/coaching/README.md#coach-consent) describes.
- **The message is kept before anything is sent**, and Try again after a cut-off answer sends the same message ID, so the model is never asked twice.
- **Stop frees the composer at once**, and the phone never closes the stream.
- **This month's limit** is said as the day the Coach answers again, never what it costs.
  A Workout Review the limit stopped is said on its Activity only, so the Coach tab never reads as unable to answer the athlete's own questions.
- **A Proposal the Coach drafts is the same card as everywhere else**, and the plan changes only once the athlete accepts it.
- **What always waits for the athlete** is drawn locked in the Coach's settings, never as switches: changing the plan, sending Workouts to the watch and changing Goal Events.

### Charts

Each chart has a sentence saying what it shows, a legend naming every colour, a line VoiceOver reads in place of the drawing, and a table of the same values behind a tap.
A colour stands for one thing, so Fitness and Fatigue have colours apart from the Sports', and no series relies on colour alone.

### Numbers and dates

A time, distance or pace reads the same on every screen, so an Activity's "1 h 25" on Home is never "1:25" somewhere else.
Every screen formats through `src/format/format.ts`, shared with the Coach through [`@repo/contracts`](../packages/contracts/README.md), so its sentences and the app's agree.

| What       | Reads as                                                    |
| ---------- | ----------------------------------------------------------- |
| Duration   | "1 h 25", or "53 min" under an hour, to the nearest minute  |
| Distance   | "850 m" under a kilometre, "12.4 km", and "312 km" from 100 |
| Pace       | "4:38 /km", and "5:17–5:59 /km" for a range                 |
| Power      | "245 W", and "136–186 W" for a range                        |
| Heart rate | "171 bpm"                                                   |
| Time       | "07:05", on the 24-hour clock                               |
| Day        | "Sun 6 Dec", and "Wed 31 Dec 2025" in another year          |
| Date       | "7 December 2026", for one that needs its year              |
| Long day   | "Wednesday 14 January", with the year in another year       |
| Change     | "+3", "−7" or "0", with the minus sign U+2212               |
| Best time  | "46:12", or "1:41:30" from an hour, to the nearest second   |

- **Always metric**; a setting for miles waits until an athlete needs one.
- **British English on every phone**, whatever its region.
  Every word in the app is English, and a Dutch decimal comma inside an English sentence reads as a mistake.
  It also keeps the tests honest: Node and the phone ship different locale data, so a locale-driven format could pass in a test and read differently on a phone.
- **The phone's own time zone** goes with every request, so TrainWise marks a Workout missed by the athlete's own days.

### Notifications

A Proposal for a Missed Workout or for pain matters within a day, so when one arrives while the app is closed, the athlete gets a quiet Notification that opens it.
A Notification here is local: the app posts it itself after an Update, because remote push needs an Apple Developer team, which there is not yet.

- **The system decides when.** It wakes the app at most once an hour, often overnight, and not at all when Background App Refresh is off or Low Power Mode is on.
  So a Notification can come hours late, and opening the app is still the surest way to see what waits.
- **On the simulator** the background wake never runs, so try it on an iPhone.
  A Notification and its tap can be tried there with `xcrun simctl push`, whose payload's `body` carries the `url` to open.

### Deleting an account

An athlete can erase everything TrainWise keeps about them, as [erasing an account](../backend/domain/erasure/README.md) describes.

- **It waits on the network**, since erasing happens on the server; with no connection it says so and sends nothing.
- **Before it sends, the app stops syncing and sending product events**, so nothing reaches the server while the account goes.
- **Once erased**, the app signs out and deletes that person's database file.
  If the answer never arrives, a note kept outside the file finishes the job at the next launch.
- **Signed out counts as erased only when Clerk itself says the User is gone**; otherwise the phone keeps its file and says it is not finished.
  Test: `keeps the phone file when it is signed out but Clerk still has the User, since nothing may be erased`.

### Exporting your data

An athlete can take a copy of their own Weeks, Proposals, Forecasts and Activities as one file, the Export, which [`@repo/contracts`](../packages/contracts/README.md#the-export) describes, and make an Export Token so a script of their own can fetch it.

It waits on the network, since only the server holds what the Export reads.
The token is shown once, since the server keeps only its fingerprint and the phone keeps nothing.

## The Today widget

The Today widget shows today's Workout on the iPhone's home screen and Lock Screen, so the athlete sees what to train without opening the app.
It is a smaller Home: it shows nothing Home does not.

- **The app writes, the widget draws.** The widget runs apart from the app, in a runtime with no imports and no module scope, so it only puts the words it is given on screen.
  Every word and number comes from the same functions as Home, in `src/widgets/today-entries.ts`.
- **Its colours are the Quiet tokens written out**, so a change to `quiet.css` is a change to the widget too.
  Test: `are every one a colour of the Quiet design system`.

## Product events and feature flags

TrainWise counts how athletes use the app, so activation and retention can be measured, and turns a new feature on for one athlete before everyone, without a new build.
Both come from PostHog EU Cloud.
Without `EXPO_PUBLIC_POSTHOG_KEY` nothing is sent and every flag is off.

### When events are sent

Only once the athlete taps Allow, in Setup's last step or in Privacy; with no answer nothing is sent, from any build.

- **An Allow waits for TrainWise to have it, and a Don't allow stops the phone at once**, so the phone never sends on an Allow TrainWise does not have.
  The server follows a Don't allow once it arrives, as [the `athletes` context](../backend/domain/contexts/athletes/README.md#tracking-choice) describes.
- **Feature flags load whatever the answer**, since they run TrainWise's experiments and asking for them sends only the user ID they are evaluated for, and no event; the step says so.
- **A Synthetic Athlete sends nothing.**

### What is sent

Every event and its properties are in `ProductEvents` in `src/product-events/posthog.ts`, beside `$screen`, which names each screen that opens by its route pattern.
PostHog adds the app's version and the phone's system, language and time zone; GeoIP is off, so no location is worked out.

- **An event never carries a health value, a Coach message, a Workout, a name or an email**; its only properties are a few fixed words.
- **`from` tells the way in.** A Progress section's `$screen` carries `progress` or `bell`, and today's Workout or Home opened from the Today widget carries `widget`.
- **A Progress section earns its place by being opened again.** One that fewer than 1 in 5 of the athletes who opened it open again within 8 weeks is merged into another or removed.
  Opening it again means on a later day, so count distinct days, never events: coming back to a section from a screen it opened sends its `$screen` again on the same day.
- **The widget earns its place by being kept and used**: athletes who add it still have it 8 weeks later, and tap through on days with a Workout, which `from: widget` shows.
  `widget_installed` is sent once a day while one is added; if fewer than 1 in 5 of the athletes who added it still have it after 8 weeks, it is removed or rethought.

### Feature flags

A feature that is not ready for everyone waits behind a flag, which PostHog turns on for one athlete first and then for everyone.
A flag is off until PostHog has said it is on, and the phone keeps the last answer, so a flag holds offline.

- **Read a flag in one place**, the screen that shows the feature.
- **A new flag goes in `FLAGS`** in [`@repo/contracts`](../packages/contracts/README.md), with a plain name.
  The next deploy makes it in PostHog, off for everyone, and the owner turns it on there, as [the backend's README](../backend/README.md#the-apps-feature-flags) describes.
- **A new Progress section waits behind its own flag**, so each can be judged and removed on its own.
  Four still do: What to work on, Bests, Getting fitter, and Easy and hard.
- **Once it has been on for everyone, remove it from `FLAGS`** with every check that reads it.
  The deploy leaves it in PostHog, since builds already on phones still read it and would hide the feature without it; delete it there by hand once no installed build reads it.

## Crash reports

When the app fails, Sentry gets a crash report, so a bug can be fixed even when nobody reports it.
Without `EXPO_PUBLIC_SENTRY_DSN`, and in every development build, nothing is sent.

- **A report is cut to an allowlist** before it leaves the phone, by `scrubEvent`, as the servers' reports are by [`backend/domain/platform/sentry.ts`](../backend/domain/platform/sentry.ts).
  Never add an error's message, a request's URL or a log line to that list, since each can hold an ID or a person's words.
- **It carries the Clerk user ID only while product events may be sent**, as [When events are sent](#when-events-are-sent) describes.
- **Keep the iPhone's own network breadcrumbs off**, and `sendDefaultPii` too.
- **Report a caught error with a name and a code**, through `Sentry.captureException`, or `reportError` in logic a spec runs: words, such as `captureMessage`'s, never reach Sentry.

## Building a screen

A screen is made from the building blocks in `src/ui`, and each one meets the same bar, so a screen built from them does too.
The way to check a design is in [`visual-craft`](../.claude/skills/visual-craft/SKILL.md), and a new screen starts from [`design-then-build`](../.claude/skills/design-then-build/SKILL.md).

- Every control is at least 44 points and tells VoiceOver its role and label.
- Nothing is said by colour alone: a Sport shows its name, a Zone its number, and an error an icon and words.
- Text grows with the phone's text size and wraps rather than being cut off, and rows give way to fewer columns.
- Every colour is a token from the Quiet design system in `packages/brand`, defined for both light and dark.
- A part that changes layout at the accessibility text sizes uses `Stacking`, or it keeps its old layout's sizes until the screen reopens.

A new building block joins the gallery, a screen that shows them all, which a development build opens at `trainwise://gallery`.

### How the app feels

TrainWise should feel like a coach you trust: calm, quick and precise, with a little delight only at moments that matter.
Its times are under [Limits](#limits).

- **Motion** is short and has a reason: a button presses in, a new row or a passing note fades, and a done mark settles.
  Beyond those, only what is still working moves, such as the mark in a tab's bar while it updates and a placeholder, and what a finger moves: nothing slides in, bounces or counts up.
  Movement stops under Reduce Motion, where the bar says "Updating…" in words instead; only a short fade may stay.
- **Haptics** mark a plan accepted, a finished Workout landing while the app is open, a refusal and a saved form, and nothing else but a Workout lifted and dragged across days.
  Choosing, toggling and moving around stay silent.
  Reporting pain or adding time off is not a refusal, so it plays the saved tap.
  A simulator plays none of them, so check a change to them on a phone.
- **A button that sends something** ignores every tap until it settles, so nothing goes twice.
- **Waiting** shows nothing at first, then a placeholder shaped like the content, long enough that it never blinks, and later says it is taking longer than usual, with a way to carry on.
- **Saving** shows as done at once, since it is stored on the phone, and interrupts only when TrainWise refuses it.
  A saved form shows a brief check beside the new value, with no toast; one that goes back once it saves says Saved to VoiceOver instead.
  The one toast is Undo after a change made by hand, since the drag or sheet that made it is gone.

## Testing

- **Logic** is plain TypeScript with a Vitest spec beside it, which `pnpm --filter mobile tests` and CI run.
  Code that uses the phone's database runs against SQLite in Node, with the same migrations the app runs.
  Vitest does not render components here.
- **Screens and journeys** are Maestro flows in `maestro`, run on a simulator with `pnpm --filter mobile e2e`.
  CI runs about ten of them on a pull request that changes the app and every one each night, in light only, and blocks no merge on them yet, so the flows a change touches are still on whoever makes it.
  Its keys are the secret `CLERK_SECRET_KEY` and the variable `CLERK_PUBLISHABLE_KEY` of the GitHub environment `app-flows`, from Clerk's development instance, never production's.
  Each flow opens the app signed out, signs in as one of Clerk's test addresses, which send no email, agrees to the use of health data, connects the fake Intervals.icu and says no to TrainWise learning how the app is used, so it starts on Home; a flow that asks the Coach turns it on first.
- **The bundler** is this checkout's own: `pnpm --filter mobile e2e` finds it, and stops when none serves this checkout.
  A bare `maestro test` opens the one on 8081, which may be another checkout's, so the app runs that checkout's code and its settings, such as which Clerk instance it signs in to.
  Pass `--device <udid>` to run on this checkout's simulator rather than whichever booted first, and to name screenshots by its light or dark appearance.
- **Flows share one Athlete**, the usual test address, on one local backend, so a flow must leave nothing that changes what a later flow sees.
  One that would signs up an Athlete of its own, with an address from `maestro/scripts/test-address.js`.
  Pain is the case that bites: a Pain Report's Restriction takes the coming days' running or training out of every plan drafted after it.
- **A session synced today makes today's Workout done**, for every Athlete connected to the fake Intervals.icu and each new one through its history.
  So a flow that needs today's Workout still to do first runs `maestro/scripts/delete-sessions.js`.
- **TrainWise asks what is next once for each race**, so `race-recap.yaml`, which races the same Goal Event all day, has an Athlete of its own too.
- **A day's Check-in is decided once**, so the Check-in flow runs on a backend reset with `pnpm env:reset backend`.
- **The development Clerk instance** must sign people in with an email code alone and allow sign-ups, and holds at most 100 Users.
  Once Maestro exits, pass or fail, the runner deletes the Users its own run signed up, so another checkout's run keeps its Users.
  It reads the instance's `CLERK_SECRET_KEY` from `backend/.env` and refuses one that is not a development key; without one, the run leaves its Users behind.
  A killed run or a bare `maestro test` leaves them too, so `pnpm --filter mobile e2e:clean-users` deletes the test Users made more than 15 minutes ago, never the shared one or a Synthetic Athlete's, and `--list` only counts them.
- **How a screen looks** is checked by eye: `pnpm --filter mobile e2e:gallery` photographs the gallery in both themes, at the default text size and at iOS's largest, into `mobile/screenshots`.
  It changes the text size of the booted simulator, so run it with only one booted, and look at every picture.

## Limits

The numbers an athlete notices, each changed only together with its constant.
The owner set the first three; the others are defaults.

| What                                               | Limit                                                                        | Held by                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Waiting shows nothing, then a placeholder          | 300 ms, then for at least 500 ms                                             | `SHOW_AFTER_MS` and `SHOWN_FOR_MS`                          |
| Waiting says it is taking longer than usual        | After 10 seconds                                                             | `LONGER_AFTER_MS`                                           |
| A button presses, a row fades, a done mark settles | 150, 200 and 250 ms                                                          | `PRESS_MS`, `FADE_MS` and `SETTLE_MS` in `src/ui/motion.ts` |
| Undo after a change by hand                        | 6 seconds, or 12 with VoiceOver or at the accessibility text sizes           | `SHOWN_MS` and `SPOKEN_MS` in `src/ui/toast.tsx`            |
| A Workout can be moved, or its exercises changed   | From today to the end of next week                                           | `endOfNextWeek`                                             |
| A change is said to be stuck                       | After 5 failed sends, or at once when TrainWise rejects the request          | `STUCK_AFTER`                                               |
| A failed send is tried again                       | After 2 seconds, doubling to at most 5 minutes                               | `RETRY_FIRST_MS` and `RETRY_MOST_MS`                        |
| Updates while history arrives                      | Every 5 seconds                                                              | `FOLLOW_IMPORT_MS`                                          |
| Home's coming days                                 | Up to 3                                                                      | `NEXT_DAYS`                                                 |
| The reminder to set an accepted Threshold          | Until it changes, or for 14 days                                             | `REMINDER_DAYS` in `src/thresholds/proposal-view.ts`        |
| Daily reminders scheduled ahead                    | 7 days                                                                       | `REMINDER_DAYS` in `src/notifications/reminder.ts`          |
| The trial, and its reminder                        | 14 days, 3 before it ends                                                    | `TRIAL_DAYS` and `REMIND_DAYS_BEFORE`                       |
| A Workout Review still notifies                    | 2 days after it was written                                                  | `RECENT_MS` in `src/notifications/workout-reviews.ts`       |
| Apple Health is read back                          | 43 days, today included                                                      | `HEALTH_DAYS`                                               |
| Last night's sleep is sent                         | Once the athlete opens the app, or 2 hours after it ended                    | `NIGHT_OVER_MS`                                             |
| A best is new                                      | For 4 weeks, against the 12 months before it                                 | `NEW_MS` and `YEAR_MS`                                      |
| A best is past what any person has done            | Such as a 10 km under 25:00, or more than 650 W for 20 minutes               | `PLAUSIBLE`                                                 |
| A week says "Easy too hard"                        | 8 points or more under the plan's easy share, with at least 2 hours in zones | `WELL_UNDER` and `LEAST_FOR_NOTE`                           |
| Easy and hard looks back                           | 4 weeks on its card, 6 in its bars                                           | `CARD_WEEKS` and `SHOWN_WEEKS`                              |
| Getting fitter looks back                          | 12 months                                                                    | `SEASON_MONTHS`                                             |
| Pace and power pool                                | The 4 weeks up to each point                                                 | `POOLED_WEEKS`                                              |
| A Forecast says which day it is from               | From 2 days old                                                              | `src/forecast/describe.ts`                                  |
| A message another request is answering             | Asked for every 3 seconds, for 2 minutes                                     | `ANSWERING_WAIT_MS` and `ANSWERING_TRIES`                   |
| The widget knows ahead                             | 7 days                                                                       | `WIDGET_DAYS`                                               |

## Owner choices

- The app is calm: [motion](#how-the-app-feels) is short, has a reason and stops under Reduce Motion (`src/ui/motion.ts`).
- [Haptics](#how-the-app-feels) mark only moments that mean something, with no setting of our own, since iOS has one (`src/ui/haptics.ts`).
- A wait never blinks and never ends in a dead end (`src/ui/wait-stage.ts`).
- A change shows as done at once and a saved form confirms in place, with no toast (`src/ui/saved.tsx`).
- Every colour, size and the Inter font come from the Quiet design system the owner chose (`packages/brand/src/quiet.css`).
- The app says Accept, not Approve, the word athletes know from other training apps, and keeps "taper" and "peak" (`src/plan/draft-card.tsx`).
- Home answers what to do today and stops there, since the athlete opens TrainWise to know what to do (`src/app/(app)/(tabs)/index.tsx`).
- Activities have a tab of their own, and the last tab is called Progress (`src/ui/tab-bar.tsx`).
- The Weekly Review waits on Home only until it is first opened (`is offered until it is opened, stays put through a later Update, and a new review is offered again`).
- Setup is short and guided, and runs while the athlete's history arrives (`src/setup/steps.ts`).
- Setup asks which Sports to train, filled in from what the athlete did lately, so it is one tap when the guess is right (`src/sports/rules.ts`).
- Race week runs in race order: pacing, the Taper left, then fuelling, whose ticks stay on the phone (`src/race-week/race-week-view.tsx`).
- Readiness leads with its word, then its parts (`src/readiness/readiness-view.tsx`).
- Check-ins have a switch in the Coach's settings, which changes only the Notification (`notifyCheckIns`).
- A Forecast's row leads with its range, then its date and distance (`src/forecast/forecast-rows.tsx`).
- A Workout Review waits in Waiting for you, as an Insight does (`src/waiting/waiting.tsx`).
- A crash report is always sent, whatever the athlete answered about how they use the app, because it is how a bug that hit them gets fixed.
  It says who they are only if they allowed product events (`nameInCrashReports`).

## Not built yet

Each of these arrives with the first feature that needs it: notifications sent from the server rather than posted by the phone, Health Connect on Android, Live Activities, and connecting a watch directly rather than through Intervals.icu.
The privacy policy that Privacy and the Coach's question will link to is not written yet either.
