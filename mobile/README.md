# Mobile

The TrainWise app, for iOS and Android.

It shows an athlete what to train today and why, what they did, and what waits for their answer, and it keeps working with no signal.
What each word means is in [`GLOSSARY.md`](../GLOSSARY.md).
This README covers how to run and test the app, [what the athlete sees, and why](#what-the-athlete-sees-and-why), and the decisions the code cannot explain by itself.

It is an Expo app: React Native, with Expo Router turning each file in `src/app` into a screen, and Uniwind compiling Tailwind classes into native styles.
It runs as a development build rather than in Expo Go, because the native modules TrainWise needs, such as Apple Health and Clerk's sign-in screens, are not in Expo Go.

## Running it

You need Xcode for iOS or Android Studio for Android, and the backend running, as [`backend/README.md`](../backend/README.md#running-it) describes.

```bash
pnpm --filter mobile ios       # builds a development build and opens it in the iOS simulator
pnpm --filter mobile android   # the same on an Android emulator
pnpm --filter mobile start     # only the bundler, for a development build already installed
pnpm --filter mobile e2e       # the Maestro flows, with the app on a simulator and the backend running
```

`ios` and `android` first write the native project from `app.config.ts`, so a build always carries the current icon, permission texts and config plugins.
Building a native project generated before such a change once shipped the old icon, and crashed at launch because a permission's text was missing.
For the same reason, a library with native code, or a new icon or splash, shows only after a new build.
The icons are rendered from the brand package's SVGs with `pnpm --filter mobile icons`, so change the mark there rather than editing a PNG.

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
HealthKit is available to it, so a paid account waits until the app needs one of the others.

A development build needs the bundler on the Mac, so it stops working once you leave the house.
A Release build carries its JavaScript inside the app and talks to the production API and Clerk instance:

```bash
EXPO_PUBLIC_API_URL=https://api.trainwise.dev \
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=<the production publishable key, pk_live_...> \
pnpm --filter mobile ios --device "<your iPhone's name>" --configuration Release
```

Name the iPhone, because the list to pick it from only appears in an interactive terminal.
Both builds use the same app identifier, so installing one replaces the other, and both run for 7 days.

## Settings

The app reads these at build time, from the environment or `mobile/.env`, which git ignores.
`mobile/.envrc.example` fills the same values from 1Password instead: copy it to `mobile/.envrc`, run `direnv allow`, and keep the 1Password CLI signed in; a value it sets wins over `mobile/.env`.
[`backend/first_deploy.md`](../backend/first_deploy.md) says where each value is kept.

| Variable                                 | What it is                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`      | The Clerk instance people sign in to; required, the app will not start without it     |
| `EXPO_PUBLIC_API_URL`                    | Overrides the API; an EAS build uses `api.trainwise.dev`, development the local API   |
| `EXPO_PUBLIC_SENTRY_DSN`                 | Where crashes are reported; without it, nothing is sent                               |
| `EXPO_PUBLIC_POSTHOG_KEY`                | The PostHog EU project's key; without it, PostHog stays off and every flag is off     |
| `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY` | `1` lets iOS wake the app for new Apple Health data; only with a paid Apple team      |
| `SENTRY_ORG`, `SENTRY_PROJECT`           | Where an EAS build uploads source maps                                                |
| `SENTRY_AUTH_TOKEN`                      | The token for that upload, kept as an EAS secret; without it a build skips the upload |

`mobile/.env` never reaches EAS, so a value an EAS build needs is set there as an EAS environment variable.

## Signing in

People sign in with Clerk's native screens, which offer what the Clerk dashboard enables: only email today.
The Clerk instance needs, once, its Native API turned on and the app registered as `dev.trainwise.app`.
Anyone signed out sees only the sign-in screen, so no signed-in screen checks for itself, and every call to the API carries the person's current session token.

Sign in with Apple is off until there is an Apple Developer team: its entitlement needs a signed build, even on the simulator.
To turn it on, set `ios.appleTeamId` and remove `appleSignIn: false` from the Clerk plugin in `app.config.ts`; the App Store requires it beside Google.

## Working offline

TrainWise is opened at a trailhead or in a basement gym, so every screen reads from a database on the phone rather than from the API, and shows what the phone last had when there is no signal.
Nothing the athlete enters waits on the network to save.

- **One file per person.** Each signed-in person gets their own SQLite file, so someone else signing in on the same phone never sees it.
- **Signing out keeps it.** Signing out closes the file and stops everything tied to it, so nothing is sent, fetched, scheduled or read from Apple Health for them, but the file stays.
  Signing back in as the same person opens it again, and the changes still waiting send.
  It goes only when the app is removed or the person [deletes their account](#deleting-an-account).
- **Screens read live.** A screen reads synchronously, so its first frame already shows what the phone holds, and reads again when a table it uses changes.
  Every screen showing the same thing moves to the new answer in the same frame, so a screen never sees a change before the layout that guards it.

### Updates

The app fills its database with an Update, asking the API for what changed since the last one, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
It runs once the database is ready, each time the app comes to the front, when a person pulls a screen down, and while the app is closed whenever the system wakes it.

- **A page at a time.** Each page is stored with its cursor in one transaction, so a phone that loses signal halfway carries on from the last page it stored.
- **Whole lists are replaced, never merged.** Things the API sends whole, such as Goal Events, Forecasts, Proposals and Insights, replace what the phone had, so one removed elsewhere drops out.
  A page from an older API that lacks a list leaves the phone's copy alone.
- **During the Import** of an athlete's history, the app asks again every 5 seconds while it is in front, so Activities arrive as they are stored.
- **The athlete is told only when it matters.** While all is well there is no spinner and no "Updated at" line: the mark in a tab's bar pulses while an Update runs.
  A line under the bar speaks only when the phone is offline, an Update failed, or changes are still saving, and when it last updated shows only after a pull to refresh.
  A problem takes a line of its own and fades in, since it lasts.
  Changes still saving show in a pill that fades in over the top of the content and out again, so nothing under it moves, and it keeps to the Waiting rule under How the app feels, so a change that sends at once never shows it.
- **Words newer than the build.** The server may send a reason, a question or a kind this build has no words for.
  The app skips it rather than failing or showing a code, and a Restriction it does not know counts as the strictest.
  One is skipped today: the Insight that two Weeks went well over plan has no words yet, so only its Proposal of more Availability shows.

### Sending changes

A change the athlete makes is saved as a Command: the change as the API understands it, named in [`@repo/contracts`](../packages/contracts/README.md#commands), with an ID made on the phone.
Saving applies it to the phone's own tables, where it shows straight away, and adds it to the outbox in the same transaction.
The outbox is a table in the phone's database, so it survives the app closing, the phone restarting and an app update.

- **When it sends.** Once the database is ready, after every change, each time the app comes to the front, when signal returns, and before each Update, so that Update already brings what TrainWise made of the changes.
- **In order, one send at a time**, oldest first, 50 at a time, so a Command is never in two requests at once.
- **Retries.** No signal or a failing API tries again after 2 seconds, doubling to at most 5 minutes.
  Signed out, or a request TrainWise rejects, waits for the app to come to the front instead, since trying sooner cannot help.
  A Command sent twice is harmless, because the API remembers every Command ID it has answered.
- **Accepted.** The Command stays applied until the next Update brings TrainWise's own result.
- **Refused.** The change disappears from the screen, and Home says "A change was not saved", with TrainWise's reason, until the athlete dismisses it.
- **Stuck.** When TrainWise answers fewer Commands than were sent, one failed, and the rest go again in the same order.
  After 5 failed sends, or at once when TrainWise rejects the request, Home says "A change could not be sent", with how many wait behind it, and Discard to let them go.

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
A phone can run an older build for weeks and then jump several versions, so a migration that has shipped is never edited: add a new one.
When a build starts keeping something the phone's stored rows lack, its migration makes the next Update send those rows again, rather than leaving old rows half filled.
A Season Plan Version needs no such migration: raising `SEASON_PLAN_FORMAT` in the contracts package when a Version gains a field makes the first Update that both the API and the app know it send the Versions the phone holds again, once, whichever ships first, as [the contract](../packages/contracts/README.md) describes.

Empty a whole table only through the helper for it, `clearTable`: SQLite empties a table deleted with no `WHERE` without telling the live queries, so screens would go on showing the rows.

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

Setup has six steps: agree to how TrainWise uses the athlete's training and health data, connect Intervals.icu, check the Thresholds, choose what to train, say when, and say whether TrainWise may learn how they use the app.
Choosing and saying when wait for the phone's first Update before they ask, so a reinstalled phone or a second phone never offers an empty form over what the athlete saved before.

### Consents

Before TrainWise reads anything about the athlete, sends anything to Anthropic or tells PostHog how they use the app, they say yes to it, and the server keeps each answer with when it was given and to which words, as [the `athletes` context](../backend/domain/contexts/athletes/README.md#consents) describes.
Each answer is an `answerConsent` Command, so it saves offline and the other phones follow with their next Update.

- **Health data, Setup's first step.** It says what TrainWise uses and what happens with it, with a filled I agree, since TrainWise cannot plan without the data, and Not now, which waits on a screen of its own with Read it again and Leave TrainWise.
  Leave TrainWise is a sheet with Sign out, which keeps the account, and Delete my account, which opens the delete-account screen.
  Nothing else opens until the athlete agrees, and Apple Health is not read meanwhile.
  A phone that has not had its first Update holds on a waiting screen rather than asking, so an athlete who agreed on another phone is not asked again; offline it asks anyway, and agreeing twice changes nothing.
  It cannot be taken back on its own: deleting the account withdraws it, and Privacy says so.
- **App use, Setup's last step**, asked once TrainWise's answers are on the phone, so an answer given elsewhere is never asked again.
  Don't allow and Allow weigh the same, side by side, with nothing chosen, an exception to one filled button per screen, because EU guidance treats a highlighted accept as pressure.
  It is asked once, never again after either answer, and either opens Home.
- **The Coach**, asked on the Coach tab, since an athlete may use TrainWise without it, as [The Coach](#the-coach) describes.
- **Athletes who set up before these were asked** see the health step at their next launch, titled TrainWise now asks first and without the step bar, and the app-use step after it with a line saying it used to follow the iPhone's tracking setting.
  Setup's own steps show the step bar instead: the phone notes, outside the athlete's database, that this person agreed in Setup's first step, so a restart halfway through still shows it, and forgets it once the last step is answered.
- **Privacy**, opened from the account menu, shows each answer: the health data agreement as Agreed, the Coach as a switch whose turning off asks first, and app use as a switch, with a line while an offline change waits to send.
  A row may promise only what is built, so the privacy policy joins it when it exists; the data export has its own row in the account menu, beside Delete my account, under [Exporting your data](#exporting-your-data).

### Intervals.icu

Every Activity reaches TrainWise from Intervals.icu, so a signed-in athlete who has not connected it sees only the connect screen.
A Synthetic Athlete, whose training is made up, is never held there, and with no answer from the API, such as with no signal, nobody is.

- **The phone never holds a token.** Connecting opens Intervals.icu in the system's sign-in sheet, and the API finishes it on the server, as [`providers`](../backend/domain/contexts/providers/README.md) describes.
- **A lost Connection**, one Intervals.icu stopped accepting, keeps the athlete in the app with the training they have, and Home says nothing new arrives until they connect again.
- **Could not check** is said as that, with Try again, rather than offering to connect.
- **Locally** the API talks to a fake Intervals.icu, whose consent page has Approve and Deny, so connecting needs no account anywhere.

### Hevy

Hevy is optional, so setup offers it, only to an athlete who chose strength, without asking for it.
It connects the same way, and no token reaches the phone.
A strength Workout says where it stands with Hevy: in Hevy, waiting to go, or not in Hevy with why, such as a free Hevy account already holding its 4 routines.
Once Hevy connects, setup offers Your exercises, the exercises of the athlete's Hevy list they like and avoid, before When you can train; skipping it is one tap.

### Apple Health

An athlete whose watch does not reach Intervals.icu, such as an Apple Watch, still gets Readiness from what their iPhone holds.
Apple Health can be read only on the phone, so the app reads it and sends one summary a day of each measure, never the raw samples, as [the `wellness` context](../backend/domain/contexts/wellness/README.md#wellness-from-the-phone) takes them.

- **Only after agreeing.** Nothing is read before the athlete agrees to TrainWise using their health data, and TrainWise refuses a summary sent before then, keeping none of it.
- **Asked when it means something.** Nothing asks at sign-in; iOS's own sheet asks the moment the athlete taps to turn it on, for sleep, resting heart rate and heart-rate variability, read only.
- **What arrived, not what was refused.** iOS never tells an app which kinds the athlete refused, so the screen shows the newest day TrainWise accepted of each, and for a kind with nothing, that the watch may not record it or TrainWise may not be allowed.
- **Off** stops reading and sending; what TrainWise already received stays, and only the Health app can take away the access itself.
  Turning it on again sends the whole window again.
- **Sleep** is read from one source, an Apple Watch first, so one source's moments awake are never filled with another's sleep.
  Only the main night counts, never a nap, and a night belongs to the morning the athlete woke on.
  An app can write a night in parts, so this morning's night is sent only once the athlete opens the app, or two hours after its last stretch ended, and today's Check-in is never decided on half a night.
- **HRV** from Apple Health is SDNN, and Intervals.icu's is usually RMSSD, which give different numbers, so the two are judged as different measures and never compared.
- **Days** belong to the time zone where they were recorded, so travelling never moves the days already sent.
- **Nothing is sent twice.** The phone remembers which summaries TrainWise accepted, since no Update brings them back.
- **Background delivery**, iOS waking the app when Apple Health has something new, needs an entitlement a free Apple ID cannot sign, so it is on only in a build made with `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY=1`.
  Without it the app reads Apple Health when it opens.
  Apple Health is sealed while the phone is locked, so a read then does nothing and the next one catches up.

A simulator has the Health app, so add sample data there to try it.

### Thresholds and Zones

Every Zone is set from a Threshold, so a wrong one makes each workout too easy or too hard.
TrainWise copies them from Intervals.icu and never changes them itself, as [`athletes`](../backend/domain/contexts/athletes/README.md#thresholds-and-zones) explains, so wherever the app shows one, a tap opens Intervals.icu's settings to change it there.

- **After connecting**, the Thresholds follow by a few seconds, so the setup step waits for ones copied after the connection, and after a reconnect never offers the old ones as the ones to check.
- **Zone edges.** Intervals.icu keeps each zone as its top.
  The app treats each top as belonging to its own zone, so the next starts one unit past it, such as Z2 at 137 to 186 W and Z3 from 187 W.
  That rule is reasoning, not documented: the nearest a source comes is a forum answer calling 144 bpm "the top of Z2".
- **A new Threshold.** When TrainWise proposes one, as [`planning`](../backend/domain/contexts/planning/README.md#threshold-proposals) explains, approving changes nothing in TrainWise.
  The app says to set the value at Intervals.icu, and the next Sync brings it in.
  TrainWise stops sending a Proposal once it is answered, so the phone itself keeps "Approved. One step left." in sight until the Threshold changes, or for 14 days.
- **Units.** Pace is in minutes per kilometre only; the app has no miles yet.

### What you train, when, and time off

The rules behind Chosen Sports, Availability and time off, which the code calls an Interruption, are in [the `athletes` context](../backend/domain/contexts/athletes/README.md#availability-and-interruptions), and each form follows them, so it says what is missing before TrainWise would refuse it.

- **Time off asks for a type and dates**, and for an illness, injury or surgery what the doctor allows, never a diagnosis or a note.
  That answer has nothing chosen for the athlete, and No limits is a choice of its own.
- **The form says what the plan will do** before saving, such as "No running from 3 to 17 March. Easy cycling only, up to 45 minutes a day."
  The phone cannot run the Training Engine, so those words are written from [its rules](../backend/domain/engine/README.md#interruptions-and-restrictions), and a change to the engine's rules is a change here too.
- **Ending is not removing.** Ending keeps time off that happened, with its last day; removing deletes time off added by mistake.
- **With no signal** before the first Update, the forms offer to fill in anyway, and say that saving replaces what was saved before.

## What the athlete sees, and why

The five tabs, Home, Plan, Activities, Coach and Progress, show for every athlete; a feature that is not ready for everyone waits behind a [feature flag](#feature-flags) instead.
Every tab has the same bar: the TrainWise mark, which opens Home, or on Home scrolls back to the top, a + that opens Tell TrainWise, a bell that opens Waiting for you with a count of what waits, and the avatar that opens the account menu.
The first time Home shows the +, a hint floats under the bar until the + is tapped or the hint closed; the phone keeps that it was seen in its own `seen_hints` table, which nothing sends.
The tab bar is drawn by the app rather than the system, because native tabs allow only their icons, labels and tint to change, so they could not match the design.

- **Waiting for you** holds everything that needs an answer or attention, each answered in place, so the athlete knows from any tab whether there is something to do.
  The bell counts exactly what that screen shows.
- **Home** answers one question, what to do today, and stops there: the date with Readiness in a word, today's Workout and why, then up to three coming days and one line for the week.
  What only matters for now, such as race week, the race recap, history arriving or today's Check-in, comes before today's Workout while it matters.
  Today's Workout opens with a tap anywhere on its card.
  Once it is done, it shrinks to a result row that opens its Activity and asks how hard it felt, and tomorrow's Workout or rest day takes the card under it, so Home always shows what comes next, and the coming days start the day after.
  It finds today by the phone's own calendar day, the same way the Plan tab does, so the two never disagree.
- **Progress** is a short index rather than one long page: a soft green card with the month's clearest good news, then one row per section, each with its latest number, opening its own screen.
  The rows keep one fixed order, Forecasts, What to work on, Bests, Getting fitter, Easy and hard, then Fitness and fatigue, which never changes by itself and cannot be rearranged, since movable cards drew the most complaints in other apps.
  A section stays hidden until it has data, so a new athlete never sees an empty chart, and with none shown Progress shows its empty state.
  A Win about a Forecast, in the bell, opens the Forecasts section, whose link back then reads Waiting for you.
  The good news comes from rules, never the Coach: the next Goal Event's Forecast that came down since the last one worked out before the month began, or held when nothing improved, then a Threshold that got better this month, then the Workouts done so far; it never names what got worse, and shows no card without good news.
  Pace and power and hours by Sport sit with Fitness and fatigue, under one range: they measure the weeks the athlete picks, where Getting fitter follows the season.
- **Bests**, behind the `progress-bests` flag, are the athlete's fastest runs over 400 m, 1 km, 5 km, 10 km, a half and a marathon, and a ride's most power for 5 seconds, 1, 5 and 20 minutes and an hour, over the last 12 months, found on the phone from each Activity's Best Efforts and power curve, so they show offline.
  An effort counts from inside any Activity, races and training alike, such as a 10 km inside a half marathon.
  A best is new when it beat every effort over the same distance or duration in the 12 months before it and was set in the last four weeks; the first effort in a year beats nothing, so a fresh Import marks nothing new.
  It is also never new while a run, or ride, of those 12 months is not measured yet, which the Activity's null Best Efforts or power curve says, so a history still being measured, newest first, calls nothing new against a year it has only half read; one measured with none, such as a ride without power, has an empty list and counts.
  `bestBeaten` and `stillNew` in `src/progress/bests.ts` hold that rule, the one place a new best is decided.
  An effort past what any person has done, such as a 10 km under 25:00 or more than 650 W for 20 minutes, never counts, so a GPS jump or a power spike never sets a best or hides a real one; `PLAUSIBLE` holds those limits, a few percent past the world records for a run and about 20 to 40% past world-class power for a ride, the same as the server's, and never the athlete's own Threshold, so a real breakthrough always counts.
  Any other false best the athlete hides from the Activity, at the foot of its screen: each of its bests, standing or new, is a row with a quiet Hide, which turns into Show in the same place, and Hide all from Bests, which Show in Bests undoes, takes every effort of it at once.
  A hidden effort leaves the Bests screen, the index row, its New best card and the Win, and the next best takes over, while the plan and the Coach still count the Activity.
  It is the `hideBests` Command, so it shows at once, offline too, and reaches every phone and the server's Win, as [hidden bests](../backend/domain/contexts/training/README.md#hidden-bests) describes.
  The index row reads the newest new best, such as "New: 10 km in 46:12", or the newest best when nothing is new.
  The Bests screen picks the sport with a segmented control when both have bests, then shows a green card for the newest new best, such as "10 km in 46:12" and "38 s faster than your best from October", a ride's curve against the 12 months before as a dashed line, and a row for each distance or duration with its value, the month it was set and a green New pill, or "Not yet"; each row opens the Activity it came from.
  An Activity that set a best carries the same green card while the best is still new, the same four weeks as the pill, so a beginner's early Activities do not all say New best.
  The server raises a smaller Win for an Activity of the last week that set one, by the same rule, so it waits in the bell and the Weekly Review without a Notification: "New 10 km best", with the time against the best it beat, and Bests opened from its sheet, whose link back reads Waiting for you.
  While the flag is off the Win still shows, since the good news stands on its own, but without the link, so it never opens a section that is hidden.
- **What to work on**, behind the `progress-what-to-work-on` flag, shows each Goal Event ahead, soonest first, with its Strong Point under "Going well", with the burst icon and green label Wins use, and its Limiter under "Holds you back most", in plain text with its number and what would help.
  Both are the Training Engine's, carried by the Goal Event's Forecast, so this screen and the Forecast never disagree: the Forecast's Holding it back list puts the Limiter first, in the same words, and drops the gap that said the same.
  With no Limiter only the Strong Point shows, and before there is enough to judge, it says what it waits for and how far along it is, such as "Judged once 3 weeks of your plan are behind you and a long run has heart rate. 1 week so far."
  Each judged Goal Event with a Limiter has one outline button, "Ask the Coach about this", which starts a Conversation asking why that Limiter holds it back and what would help; while the Coach cannot answer, the button stays in place, held back, and says when it can.
  The index row names the soonest judged Goal Event's Limiter, such as "Rotterdam Marathon: your long run".
  How the engine judges is in [its README](../backend/domain/engine/README.md#strong-point-and-limiter).
- **Getting fitter**, behind the `progress-getting-fitter` flag, shows three signs that the athlete is improving, a point a month over the season, the last twelve months, since a Season Plan starts again with each Version.
  The Threshold, threshold pace or, when the next Goal Event is a ride, threshold power, says how often it moved and how many of those moves the athlete approved; the phone only knows an approval made on it, since TrainWise stops sending a Threshold Proposal once it is answered.
  The next Goal Event's Forecast takes each month's last week and draws the aim, from the minimum Target to the stretch Target, as a green band.
  The easy pace is read at the heart rate the Pace and power tile uses, the top of running's Zone 2, from easy runs only: those matched to an easy or long Workout, or, with no Workout the phone knows, with an average heart rate within Zone 2; a ride has no easy power yet, since only runs' streams are fetched.
  A sign with under two months of values stays hidden, a change is green only when it got better, and a worse one is told plainly, never in red.
  Pressing or dragging across a sign's chart reads out the nearest month's value above it, the newest until then, as the Fitness and fatigue charts do.
  Every chart's readout keeps the height of its longest, so the chart below stays still as a readout wraps to more or fewer lines.
  The phone keeps the Threshold history whole from each Update's last page.
- **Easy and hard**, behind the `progress-easy-and-hard` flag, shows whether the athlete's easy training was really easy: a card with the last four weeks' easy share, such as "78% easy", and what it means against the plan, then a bar a week for six weeks, split into easy, steady and hard, with a mark at the plan's easy share.
  Both splits are worked out on the phone, in the phone's own Monday-to-Sunday weeks: what was done from each run's and ride's Time in Zones, and what was planned from each step of the current Season Plan's runs and rides, its minutes at its intensity, counted by `ZONE_KIND_OF_INTENSITY` from `@repo/contracts`, as the API counts the Zones.
  The plan counts only the Workouts due so far, today's only once done, and never a Missed Workout, so a week in progress or with a skipped long ride is held only to what it could have done.
  The card says only how its share stands against the plan's, in points, never a guess at why.
  A week 8 percentage points or more under the plan's easy share, compared unrounded, gets a gentle amber "Easy too hard", never red, but only with at least 2 hours in zones, so one short week never earns it, and never in a week the plan holds no runs or rides.
  Only the easy share is held against the plan: a sweet-spot ride in power Zone 4 counts as hard on the watch but steady in the plan, which moves steady and hard but never easy.
  An Activity without heart rate, pace or power adds nothing, and each week says how long it had in zones, so a thin week shows as thin.
- **Four states before there is data.** A screen that reads Activities shows loading during the first Update, no signal, an error with Try again, or empty once an Update arrived with nothing in it.
  Once the phone holds Activities, it shows them, whatever the signal.

### The Season Plan

The phone keeps the current Season Plan, with every earlier day as the Version current then planned it, and the newest Draft, so the plan, each Phase, each Week and each Workout open with no signal, past Weeks included.
A Version never changes, so each Update tells the API which Versions the phone holds, and the API leaves them out while they match.

- **Approving a Draft works offline.** The phone applies the [planning context's rule](../backend/domain/contexts/planning/README.md) itself: only the newest Draft made from the current plan becomes current.
  Like TrainWise, it keeps today and every begun day as the current plan has them, and every Week before the Draft's first whole, with its Phase counting on, so in the usual case nothing on Home or in an earlier Week moves when the Update brings the Version TrainWise approved.
- **Something can still move in four cases.**
  An approval still unsent past midnight keeps the day before until the next Update.
  A phone that has crossed time zones since it last reached TrainWise may keep a different day.
  An Activity TrainWise has matched but the phone has not yet received counts on TrainWise only.
  And a Draft that starts before the plan it was made from leaves an earlier day to the Draft.
- **A Draft says what it changes and what it gives up** before the athlete approves it; the first Draft has nothing to compare with.
- **Declining a Draft works offline.** It leaves the Plan tab at once, and what it was drafted from, as TrainWise sent it with the Draft, shows as "Not in your plan" until an Update says otherwise.
  The first Draft has no Decline, since there is no plan to keep; once a Proposal accepted since has reached TrainWise, Decline is the filled button, since the Draft can never be accepted.
  "Draft a plan with them" sends `draftSeasonPlan`, the same as drafting a first plan, and the Draft it brings says which changes were declined before.
- **Time trained counts only the days the plan covers**, so a plan that starts on a Wednesday never sets Monday's ride against its own hours.
  An Activity the athlete said was not training never counts.
- **Nothing planned is said as that**, with why, never as "0 min planned", and a day outside the plan says so rather than reading as rest.
- **Done wins over Missed** when both are true of a Workout.
- **Why this workout** is put into words from the reasons the Training Engine recorded with the plan, never made up on the phone.
- **Fuelling** on a run or ride longer than an hour comes with the Workout in its Version, so it opens offline; the phone only words its steps, the count of gels or bananas included, with `@repo/contracts`'s `fuellingWords`, the same words as the Race Week checklist and the Coach.
  A Workout from an API older than fuelling has none, and the section is then absent, as it is for a shorter one.
- **Changing a strength Workout's exercises works offline**, for an athlete with Hevy, on the Workout from today to the end of next week.
  Tapping an exercise opens its sheet: sets and reps within its range, the session's load as they change, close matches from the Exercise List and a search of all of it; Reorder drags them, or moves them with VoiceOver's actions.
  The phone checks a change with [`@repo/strength`](../packages/strength/README.md), as the server will, and keeps it in `exercise_changes` and `confirmed_exercise_changes`, a pair as any other the outbox replays; a refused one is undone, and the Workout says why until dismissed.
  The Exercise List itself comes with the Update, in `exercise_list`, only when TrainWise read it again since the copy the phone names.
- **Liked and avoided exercises** are marked at the foot of an exercise's sheet, after a swap, in Your exercises under What you train, and in setup; `markExercise` keeps them in `exercise_marks` and `confirmed_exercise_marks`, and the phone refuses a mark TrainWise would, such as a like past the session's places.
  Each mark redrafts the plan on TrainWise once the marks settle, so many marks make one Draft, which says it was made because the athlete changed the exercises they like and avoid.
- **A Workout's Goal Event.** Each Workout's reason ends with the Goal Event it is for and what the current Phase has done to that Goal Event's range, so each Workout visibly leads somewhere.
  A range that slipped says so plainly.

### Proposals

A Proposal is a change to part of the plan that TrainWise offers and the athlete approves or declines; only TrainWise drafts one.

- **Answering works offline**, and the card turns into Approved or Declined in place.
- **Only a Proposal drafted against the current plan can be approved**, so the card offers Approve only for one, and otherwise says why in words that never claim more than TrainWise will do.
- **Waiting is not refused.** While another approval made on the phone has not reached TrainWise, a Proposal or Draft it would replace says it waits, since TrainWise still accepts it if it refuses the other.
- **A refusal**, such as an approval made offline after the plan moved on, puts the Proposal back as waiting and says why.
- **When pain stops training**, the advice to see a doctor or physiotherapist shows on the card as well as on the screen, marked so it never reads as one more reason.
- **Changing a Workout by hand is not a Proposal.**
  See [Changing a Workout by hand](#changing-a-workout-by-hand).
- **A what-if is never stored.** A Scenario changes nothing, so the answer lives only in memory, and exploring needs a connection, since the Training Engine runs on the server.

### Changing a Workout by hand

A hold on a Workout of Home's Next list or the Week lifts it, and a drag opens the list out to every day from today to the end of next week; the Workout's own screen opens the same days as a sheet, which the hold opens instead at the accessibility text sizes.

- **The server checks, the phone only reads.** Each Update brings, for every Workout in reach, each day it may go to and the rules every other day would break, so the phone needs no Training Engine of its own and works offline.
- **A choice applies at once,** with no Proposal: `applyWorkoutOption` rewrites the shown Version as the option says, days, Week totals and what a shortened or eased Workout becomes, until the Update that brings what TrainWise made of it.
- **Undo** is the one toast in the app, for 6 seconds, or 12 with VoiceOver or at the accessibility text sizes, since the drag or sheet that made the change is gone. A change still waiting for signal is taken out of the outbox; one already sent is undone by `undoWorkoutChange`.
- **After a change not yet confirmed,** the Workouts it could affect, on the same and the neighbouring days and in the same Week, wait for the next Update, since their checked days were checked against the Week before it; the others still move.
- **Days checked on an earlier day are not used,** so nothing moves until an Update brings today's.
- **Moving back is always allowed,** the day a change took a Workout from: undoing that change while it waits, or moving it back once confirmed.
- **A refusal** puts the Workout back, as a rebuild leaves out a refused Command, and Home's "A change was not saved" names the rule.

### Activities

- **Planned against done** shows once the server has matched an Activity to its Workout.
  Each step is measured the way its Sport is coached, pace first for running and power first for cycling, and says on target or which way it was off in words as well as colour.
- **An Activity that matched nothing** asks once what it was.
  A later Workout is never offered as what it replaced, since answering would mark it done before its day.
- **The question after an Activity** has four closed answers and no open one, since what the athlete says may be health data.
  It waits three days, and an answer that reaches TrainWise after that is refused calmly on the Activity, not listed on Home as a change not saved, since nothing else changes.
- **Effort is asked once**, on the Activity, so an Activity has one Perceived Effort however it was asked.
- **On the watch.** Strength and mobility stay in the app, as the watch cannot follow sets.
  The Workout's screen and the watch screen read the same status, so the two always agree, and a Workout that did not send says why and what happens next.

### Pain

When something hurts, the athlete says so in a few taps, and TrainWise eases the coming days rather than letting them train through it, as section 7 of [`PRODUCT.md`](../PRODUCT.md) asks under Medical boundaries.

- **Closed choices, nothing chosen for them.** It asks where it hurts, how much and whether it changes how they move, never what it is.
- **Advice at once, in fixed words that name no condition**, so it shows with no signal.
  Severe pain, pain that changes how they move and pain in the chest lead with Stop training, and see a professional; chest pain adds when to call the emergency number.
- **The phone applies the engine's pain rule itself**, from a copy in [`@repo/contracts`](../packages/contracts/README.md) that the engine's own tests check, over every Pain Report of the last four weeks, so new pain keeps to the stricter rule of earlier pain still running.
- **Never "nothing needs to change".** When no Proposal comes for a report, the app says to keep to the advice whatever the plan shows, since it cannot tell nothing to ease from a plan that could not be changed.
- **The Coach never reports pain on its own word.** It drafts a Pain Report in the Conversation, and the athlete confirms it with a tap, which works with no signal.
  A draft can be sent only on the day it was drafted, since a report says how it hurts now; declining is kept on this phone only; and advice to stop stays in sight even on a draft that was declined.
- **Reporting pain is not a refusal**, so it plays the saved tap, never the warning one.

### Readiness and the Check-in

Each morning the athlete learns whether today is a day to push or to ease off, and why: one of three words, ready, go easier or easy only, never a score, and nothing that looks like a medical reading or a grade.
The Training Engine judges it, as [its README](../backend/domain/engine/README.md#readiness) describes; the phone only words and draws what it said.

- **Only the side that means less recovered counts against today**, and only that side takes the caution colour; a long night, a high HRV or fresh Form never does.
- **What cannot be judged says why** instead of drawing an empty bar: a value from an earlier day, a history too short for a Usual Range, or a part the watch does not measure.
- **Nothing ever names an illness.** A part held far off for 3 days says to ease off and take time off if the athlete feels unwell.
- **An earlier day's Readiness** is shown as that day's, in grey, never as today's.
- **What the athlete said** in a Check-in reads as what they said, never as a measurement.
- **Advice follows the plan**: on a day with nothing planned it gives no advice on training.
- **The Check-in** is asked only on a morning when the answer could change today, which the server decides, as the [wellness context](../backend/domain/contexts/wellness/README.md) describes.
  Each tap saves at once, and an answer that reaches TrainWise after its day has ended is refused.
  Soreness that hurts opens the pain sheet, so pain is asked the same way everywhere.

### Goal Events and Forecasts

- **A Forecast is always a range with how sure TrainWise is**, never one time as if it were certain, in words such as "likely between" and never "you will".
  The fast end rounds down and the slow end up, so a range never reads as one time, and every time in one Forecast is written one way.
- **No range is said, not guessed**, with why: nothing to go on yet, beyond what TrainWise forecasts, or passed.
- **After a change** to the Goal Event, the Forecast says it is being worked out again, since the one on the phone is for the Goal Event as it was.
- **Offline** it shows the last Forecast it had, and says which day it is from when that is two or more days old.
- **The form** checks what TrainWise would refuse before it saves, and warns without refusing at an unlikely pace.
  A distance such as "1,200" is refused rather than read as 1.2 km.
  A Goal Event's day is a calendar date with no time, so it reads the same in any time zone.

### Race week

In the [Race Week](../GLOSSARY.md) of an A or B Goal Event, Home leads to a screen with the Pacing Plan, what is left of the Taper and the Fuelling Checklist.
It reads only the phone, so it opens with no signal, and counts the days to go itself.

- **Pain on the day asks first.** With pain whose Restriction covers the race, the screen asks whether the athlete still races before any pacing shows, then shows the minimum Target only, so nothing nudges them towards a faster time.
  A new report or a stricter Restriction asks again.
- **The Fuelling Checklist** says it is general guidance, not medical or dietary advice.
  Its ticks stay on the phone only, since they matter for one week and are not training data.

### Your race

After an A or B Goal Event, the athlete sees how the race went and what comes next; the server recaps the race and offers recovery, as the [engine README](../backend/domain/engine/README.md#recovering-from-a-race) describes.

- **The result leads**, against the Forecast and the minimum Target; a slower race says so plainly, and that one race does not undo the training.
- **It says only what the phone can tell** about later Forecasts: a race never counts for its own Goal Event's Forecast, and one race moves a later one by 5% at most.
- **The shared image** carries the result, the Forecast range and the Target alone, never a health value, Wellness, Training Load or weekly volume.

### Insights

An Insight is something TrainWise noticed that the athlete should know before they ask; the server raises each one, as the [coaching README](../backend/domain/contexts/coaching/README.md) describes.
One that suggests a Proposal still waiting rides on that Proposal's card and shares its Notification; every other one is a row of its own in Waiting for you and notifies once.
Dismissing one takes it off this phone at once and off every other phone at its next Update, and it stays dismissed.

### Workout Review

When a finished Workout stands out, the server has the Coach write a [Workout Review](../GLOSSARY.md) of it, as the [coaching context](../backend/domain/contexts/coaching/README.md) describes, and an Update brings it as a Coach turn named after its Activity.
The phone shows nothing while the Coach writes.

- **It waits with what waits for you.** A card in Waiting for you shows the Workout and the review's first sentence, with Read it and Dismiss, and the bell counts it.
- **Showing it counts as read**, however the athlete came to it: the card, the Activity or a Notification.
  Read or dismissed, on this phone or another, it stops waiting and stays on its Activity, as a row under the numbers.
- **The numbers it rests on** are the Activity's time and Training Load against the plan and how hard it felt, read from the phone, since the review's own numbers are in its words.
- **A Proposal it drafted** shows in the review with Review the change, and also waits as any other Proposal, since only the athlete's answer changes the plan.
  Ask the Coach about it opens the review's own Conversation, where the athlete carries on.
- **One Notification.** A review written in the last two days notifies once, so a phone catching up after a while never tells of old ones.
  One that drafted a Proposal is told by that Proposal's Notification, in the review's words, opening the review.
- **This month's limit.** The Coach writes a review only below 80% of the Spend Cap, so its Activity says in one line that none was written, and the Coach tab leaves it out, so it never reads as the Coach being unable to answer the athlete's own questions.

### Weekly Review

Once a Week is judged, early on Monday, the athlete gets one look back on it and one ahead, the [Weekly Review](../GLOSSARY.md), so the habit that brings them back is weekly and needs no nagging.
It is the only place they see their Kept Weeks, and the server makes it, as [the `planning` context](../backend/domain/contexts/planning/README.md#weekly-review) describes.
A Week lighter than planned is said without blame, with "Nothing carries over, so there is nothing to make up", which holds because the Training Engine moves a missed session only to a later day of its own Week.

### The Coach

The Coach tab is where the athlete talks to the Coach, as the [coaching context](../backend/domain/contexts/coaching/README.md) describes, with a new Conversation per question.

- **It says it is an AI**: an AI label beside the tab's title, always, and each of its answers labelled Coach · AI, which VoiceOver reads as the Coach, an AI.
- **Nothing goes to Anthropic until the athlete turns it on.** Until they answer, the Coach tab is only that question, as Setup asks its own: two lines say what it does, that it runs on Claude, by Anthropic, and that it can be wrong, and what goes to Anthropic, what Anthropic keeps and what it can change each open in place, so it fits a small phone; Turn the Coach on and Keep the Coach off are of equal weight, pinned below.
  An athlete who talked to the Coach before it asked is told it now asks first.
  Pain is still reported from a Workout, the Check-in or an activity.
  Kept off, the tab is back with one line and Turn the Coach on above it, its topics that ask the Coach disabled, and Privacy turns it on or off too.
  Turning it on reaches TrainWise before the next message, which waits for it.
  TrainWise refuses every message, Workout Review and Proposal the Coach would prepare until then, as [Coach consent](../backend/domain/contexts/coaching/README.md#coach-consent) describes.

- **The message is kept before anything is sent**, so the Conversation shows it at once, and the answer is written to the phone's database as it streams, which the screen follows.
- **Past Conversations open offline**, and on a reinstalled phone, since each Update brings the settled turns.
- **The model is never asked twice.** Try again after a cut-off answer sends the same message ID.
  One message is answered at a time in a Conversation; the app asks again every 3 seconds for 2 minutes while another request answers it.
- **A message whose app closed part-way** shows as dropped, with Try again, rather than Thinking forever.
- **A message TrainWise refused says why**, never that the connection dropped.
  With no agreement to the Coach, such as from a build that never asked, it says the Coach is off, with Turn the Coach on, and runs an Update, so the tab asks again.
  A fault on TrainWise's side says Something went wrong.
- **No answer still says what to do in pain.** The athlete may have asked about chest pain, so under every turn that ended without an answer, and wherever no signal or this month's limit keeps them from asking, the app shows fixed words of its own with Something hurts to tap.
  They are always there rather than guessed from what the athlete wrote, share the Pain Report's emergency words from `src/pain/advice.ts`, and show once after several unanswered turns in a row.
  A declined turn shows none of what the Coach had written.
- **The message box grows as the athlete types**, a line at a time up to five, or two at the accessibility text sizes, then scrolls and keeps the line being typed in view.
  At rest it is a pill with Send inside; once there is text, the words take the box's full width and Send sits on a row of its own below them.
  The box is given its text on every keystroke, outside a transition: iOS grows a field only from the text it is given, and text that lags the keyboard drops letters.
  The field spans the box in both shapes and only Send moves, since React Native kept the open shape's layout after sending when the field switched between sharing a wrapping row with Send and taking the full width, and the sent message was drawn over the end of the answer before it.
- **No signal** is said in the composer, and nothing is kept as if sent.
  That notice takes at most a third of the screen and scrolls within it, since at the largest text size it once covered the whole Coach tab, Something hurts included.
  "Why today's workout?" then opens the Workout, whose reasons are on the phone, and Something hurts opens the pain sheet, which works offline.
- **This month's limit.** Once the Spend Cap is reached, the composer says the day the Coach answers again, and never what it costs.
- **A Proposal the Coach drafts** is the same card as everywhere else, approved the same way.
  One that moves a Workout onto a day of time off the athlete said they can train on leads with that day coming out of their time off; the time off list changes with the Update after it is approved, since only TrainWise splits or shortens it.
- **A card of the athlete's data** answers a question about a Week, an Activity against its Workout, Readiness or a Forecast: a short verdict, the card, then at most a question or next step.
  The server builds it from the same tool answer the Coach read, as the [coaching context](../backend/domain/contexts/coaching/README.md#cards) describes, and the phone keeps it with the turn, so an old answer keeps the card it had and opens offline.
  The whole card is one button to the screen as it is now; a Week's Workout not done as written gets its own line, to its Activity, since seven tappable rows would double the card's height.
  The phone compares the card with its own data and says "Changed since this answer" inside it when an Activity arrived, the plan moved, or Readiness or the Forecast was worked out again.
  A Workout Review draws the same Workout card, from the phone's own Activity, in place of its number tiles.
- **Pin, archive and delete** are swipes, and a long press offers the same, since a swipe shows nothing until someone knows to try it.
  An archived Conversation comes back when the athlete asks it something, and a deleted one is erased from every phone.

### The Coach's settings

The athlete chooses how the Coach reaches them and what it does without asking, their [Coach Settings](../GLOSSARY.md), as section 5.3 of the [product brief](../PRODUCT.md) asks.
What always waits for approval, changing the plan, sending Workouts to the watch and changing Goal Events, is drawn locked, never as switches.
A Notification for something the Coach no longer does on its own shows as off, with why.
Each change saves at once, so it works offline and a second phone follows with its next Update.
They apply only while the Coach is on.

### Fitness and Fatigue

Fitness, Fatigue and Form, as [`GLOSSARY.md`](../GLOSSARY.md) defines them, are worked out on the phone from the Training Load of the Activities it holds.
On the phone rather than in the API, because then they open with no signal, move the moment an Update brings an Activity, and are a pure function checked against numbers worked by hand.
The model, and Form's zones, are Intervals.icu's, which the [training context](../backend/domain/contexts/training/README.md) states.

- **The three numbers always add up**: Form on screen is the Fitness shown minus the Fatigue shown.
- **Form counts what is done today**, as Intervals.icu does, so a morning session shows at once rather than tomorrow.
- **Pace and power** each pool four weeks, so one easy ride or hot run does not make a line jump, and a change is said only once two Activities were measured.

### Charts

Each chart has a sentence saying what it shows, a legend naming every colour, a line VoiceOver reads in place of the drawing, and a table of the same values behind a tap.
A colour stands for one thing, so Fitness and Fatigue have colours apart from the Sports', and no series relies on colour alone.
At the accessibility text sizes the axis numbers, which cannot grow, give way to a pointer to the table.

### Numbers and dates

A time, distance or pace reads the same on every screen, so an Activity's "1 h 25" on Home is never "1:25" somewhere else.
Every screen formats through one module, shared with the Coach through [`@repo/contracts`](../packages/contracts/README.md), so its sentences and the app's agree.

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
- **The phone's own time zone**, sent with every request, so TrainWise marks a Workout missed by the athlete's own days, and it follows a trip without a restart.

### Notifications

A Proposal for a Missed Workout or for pain matters within a day, so when one arrives while the app is closed, the athlete gets a quiet Notification that opens it.
A Notification here is local: the app posts it itself after an Update, because remote push needs an Apple Developer team, which there is not yet.

- **The system decides when.** It wakes the app at most once an hour, often overnight, and not at all when Background App Refresh is off or Low Power Mode is on.
  So a Notification can come hours late, and opening the app is still the surest way to see what waits.
- **Once per thing.** Each Proposal, question, Check-in, Insight, Weekly Review and Workout Review notifies once.
  One that arrives with the app in front does not notify, because the app already shows it, and a kind turned off never brings old ones when turned back on.
  A Notification goes away once what it announced leaves the phone, so it never opens an empty screen.
- **Quiet hours** hold a Notification until they end.
- **The daily reminder** is scheduled from the phone's own plan, so it reminds with no signal, and never moves to another day.
- **Asking permission** happens only with the app in front and something waiting, never at sign-in, for alerts with no sound and no badge, once per phone.
  Saying no changes nothing else.
- **On the simulator** the background wake never runs, so try it on an iPhone.
  A Notification and its tap can be tried there with `xcrun simctl push`, whose payload's `body` carries the `url` to open.

### Deleting an account

An athlete can erase everything TrainWise keeps about them, as [erasing an account](../backend/domain/erasure/README.md) describes.

- **It asks twice**, and lists what goes in the athlete's words.
- **It is the one thing that waits on the network**, since erasing happens on the server; with no connection it says so and sends nothing.
- **Before it sends, the app stops syncing and sending product events**, so nothing reaches the server while the account goes.
- **If TrainWise could not finish**, it says so, with Try again, which carries on where the server stopped.
- **Once erased**, the app signs out and deletes that person's database file.
  If the answer never arrives, because the app was killed after the server finished, a note kept outside the person's file finishes the job at the next launch.
- **Signed out counts as erased only when Clerk itself says the User is gone**; otherwise the phone keeps its file and says it is not finished.

### Exporting your data

An athlete can take a copy of their own Weeks, Proposals, Forecasts and Activities as one file, the Export, which [`@repo/contracts`](../packages/contracts/README.md#the-export) describes, and make an Export Token so a script of their own can fetch it.

- **Like deleting, it waits on the network**, since only the server holds what the Export reads and the token's fingerprint; with no connection it says so and changes nothing.
- **Share a copy** asks for the whole Export, from the week the athlete joined, writes it to the app's cache as `trainwise-export-<day>.json` and opens iOS's own share sheet, so the athlete chooses where it goes.
  The file is checked against the contract first, so a broken Export is never shared.
- **The token is shown once**, right after it is made, with Copy token, and is kept only while the screen is open: the server keeps its fingerprint alone.
  After that the screen shows until when it works and when a script last used it, with Renew for 90 days and Delete token, which asks first.
  Whether one exists is asked each time the screen opens, in `src/export/export-token.ts`, so its last use is current; what it showed stays on screen until TrainWise answers.

## The Today widget

The Today widget shows today's Workout on the iPhone's home screen, small and medium, and on the Lock Screen, so the athlete sees what to train without opening the app.
It is a smaller Home: it shows nothing Home does not, and nothing more.

- **The app writes, the widget draws.** `expo-widgets` builds the widget from `src/widgets/today-widget.tsx`, which runs in the widget's own runtime, with no imports and no module scope, and only puts the words it is given on screen.
  Every word and number comes from the same functions as Home, in `src/widgets/today-entries.ts`, which has the spec.
  Its colours are the Quiet tokens written out, since it can import nothing, and a spec keeps them equal to `quiet.css`.
- **A week ahead.** On opening the database, each time the app comes to the front, and after each Update, including one the system wakes the app for, the app writes one entry for each of the next 7 days from local midnight, so the day turns over with the app closed.
  An entry for a day after the one it was written on says how old it is, "As of Mon", since a Workout done that day shows as done only after an Update.
- **Signing out**, or deleting the account, closes the database, which leaves the widget showing a sign-in line and nothing about the person.
- **Its link** is always `trainwise://today?from=widget`, which opens the Workout the widget shows for today, or Home on a rest day or without a plan, worked out as it opens, so an entry written days ago still opens today.
- **Native setup** is the `expo-widgets` plugin in `app.config.ts`, with the App Group `group.dev.trainwise.app` the two share, and `modules/widget-families`, a local Expo module that asks WidgetKit which sizes are added, for the `widget_installed` product event; `expo-widgets` cannot say.

## Product events and feature flags

TrainWise counts how athletes use the app, so activation and retention can be measured, and turns a new feature on for one athlete before everyone, without a new build.
Both come from PostHog EU Cloud.
Without `EXPO_PUBLIC_POSTHOG_KEY` nothing is sent and every flag is off.

### When events are sent

Only once the athlete taps Allow, in Setup's last step or in Privacy; with no answer nothing is sent, in a release build and a development build alike, and every event says which kind of build sent it, so testing can be left out of a count.

- **Waits for TrainWise.** An Allow given offline sends nothing until TrainWise has it, through the next Update, so the phone and the server never disagree about whether events may go.
- **Stops at once.** Turning the switch off in Privacy stops the phone before TrainWise hears of it, and the server follows once the change arrives, as [the `athletes` context](../backend/domain/contexts/athletes/README.md#tracking-choice) describes.
- **Feature flags load whatever the answer**, since they run TrainWise's experiments and asking for them sends only the user ID they are evaluated for, and no event; the step says so.
- **The iPhone's tracking setting plays no part.** The app never reads it and declares no tracking permission: it is about tracking across other companies' apps, which TrainWise does not do, and it is not consent.

### What is sent

Events are tied to the Clerk user ID, from when the person's database opens until it closes.
Nothing is sent until the API has said the athlete is real, so a Synthetic Athlete sends nothing.
An event never carries a health value, a Coach message, a Workout, a name or an email; its only properties are a few fixed words.
PostHog adds the app's version and the phone's system, language and time zone; GeoIP is off, so no location is worked out.

| Event                   | When                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `signed_in`             | Someone signs in, rather than opens the app still signed in                           |
| `connected_intervals`   | Intervals.icu answers that the Connection is made                                     |
| `import_finished`       | An Update brings an Import that finished in the last day, once for each Import        |
| `season_plan_accepted`  | The athlete accepts a Draft                                                           |
| `proposal_accepted`     | The athlete accepts a Proposal, with `kind` `plan` or `threshold`                     |
| `proposal_declined`     | The athlete declines one, with the same `kind`                                        |
| `coach_asked`           | The athlete sends the Coach a message; not Try again                                  |
| `opened_on_workout_day` | The app comes to the front on a day the Season Plan holds a Workout, once a day       |
| `widget_installed`      | The app comes to the front with a Today widget added, once a day, with its `sizes`    |
| `$screen`               | A screen opens, named by its route pattern, such as `/conversation/[id]`, never an ID |

A Progress section's `$screen` also carries `from`, `progress` or `bell`, so the index can be told from a Win as the way in: a Win about a Forecast opens the Forecasts section from its sheet with `from` `bell`, and a Win about a new best opens Bests the same way.
Today's Workout or Home opened from the Today widget carries `from` `widget`, and `widget_installed` lists the sizes added, `small`, `medium` and `lock`, and is sent only while one is.
The widget earns its place when athletes who add it keep it, still sending `widget_installed` 8 weeks later, and tap through on days with a Workout; if fewer than 1 in 5 who added it still have it after 8 weeks, it is removed or rethought.
How often athletes open a section, and open it again, says whether it earns its place: one that fewer than 1 in 5 of the athletes who opened it open again within 8 weeks is merged into another or removed.
Opening it again means opening it on a later day, so the count is of distinct days, never of events: coming back to a section from a screen it opened, such as a Forecast, sends its `$screen` again on the same day.

### Feature flags

A feature that is not ready for everyone waits behind a flag, which PostHog turns on for one athlete first and then for everyone.
The phone keeps the last answer PostHog gave, so a flag holds offline and after a restart; a flag is off until PostHog has said it is on, and a failed answer changes nothing.
It asks again at launch and after every Update that worked.

Read a flag in one place, the screen that shows the feature.
A new flag goes in `FLAGS` in [`@repo/contracts`](../packages/contracts/README.md), with a plain name, and the next deploy makes it in PostHog, off for everyone, as [the backend's README](../backend/README.md#the-apps-feature-flags) describes; the owner turns it on there.
A new Progress section waits behind its own flag, `progress-what-to-work-on`, `progress-bests`, `progress-getting-fitter` or `progress-easy-and-hard`, which the Progress index reads, so each can be judged and removed on its own.
Once it has been on for everyone, remove it from `FLAGS` with every check that reads it.
The deploy leaves it in PostHog, since builds already on phones still read it and would hide the feature without it; delete it there by hand once no installed build reads it.

## Crash reports

When the app fails, Sentry gets a crash report, so a bug can be fixed even when nobody reports it.
Without `EXPO_PUBLIC_SENTRY_DSN`, and in every development build, nothing is sent.

A report is always sent, whatever the athlete answered about learning how they use the app.
That answer is about counting what they do, while a crash report is how a bug that hit them gets fixed, and it holds nothing that says who they are unless they allowed it.

- **Cut to an allowlist** before it leaves the phone, by `scrubEvent` in `src/crash-reports/scrub.ts`, as the servers' reports are by [`backend/domain/platform/sentry.ts`](../backend/domain/platform/sentry.ts).
  It keeps each error's type, named by `errorIdentity` from [`@repo/contracts`](../packages/contracts/README.md), its class and code and never its message; its stack frames without their lines of code or local variables; the screen, by its route pattern, such as `/conversation/[id]`; the app's version; and the phone's model and system.
- **Breadcrumbs keep only their category, level and time.**
  The console's are dropped whole, since a log line can say anything, and a request's breadcrumb loses its URL, which can hold an ID; the iPhone's own network breadcrumbs are off, so a native crash cannot carry one either.
- **The Clerk user ID only once the athlete allowed it**, on the same answer product events wait for, as [When events are sent](#when-events-are-sent) describes, and gone again when they turn it off, sign out or delete their account.
  `sendDefaultPii` stays off, so a report asks Sentry to work out no IP address.
- **A crash in native code** is written by the iPhone's Sentry SDK on the next launch, past `scrubEvent`, so it keeps the native error's own reason and the phone's full device details; its breadcrumbs and user ID follow the rules above.

Report a caught error with `Sentry.captureException`, and give it a name and a code rather than words, since only those survive: `captureMessage`'s text never reaches Sentry.

## Building a screen

A screen is made from the building blocks in `src/ui`, and each one meets the same bar, so a screen built from them does too.
The way to check a design is in [`visual-craft`](../.claude/skills/visual-craft/SKILL.md), and a new screen starts from [`design-then-build`](../.claude/skills/design-then-build/SKILL.md).

- Every control is at least 44 points and tells VoiceOver its role and label.
- Nothing is said by colour alone: a Sport shows its name, a Zone its number, and an error an icon and words.
- Text grows with the phone's text size and wraps rather than being cut off, and rows give way to fewer columns.
- Every word goes through the app's own `Text`, which carries Inter; React Native has no default font, so its own `Text` shows in the system font.
- Every colour is a token from the Quiet design system in `packages/brand`, defined for both light and dark.
- A name such as Intervals.icu stays on one line, where iOS could otherwise break it at the dot.
- A part that changes layout at the accessibility text sizes uses the block made for it.
  React Native keeps each part's width from the layout before, so without it a part keeps its old layout's sizes until the screen reopens.

A new building block joins the gallery, a screen that shows them all, which a development build opens at `trainwise://gallery`.

### How the app feels

TrainWise should feel like a coach you trust: calm, quick and precise, with a little delight only at moments that matter.

- **Motion** is short and has a reason: a button presses in over 150 ms, a new row fades in over 200 ms, and a done mark settles over 250 ms.
  Nothing else moves but the mark in a tab's bar while it updates: no screen slides, bounces or counts up.
  All of it stops under Reduce Motion, where the bar says "Updating…" in words instead.
- **Haptics** mark only four moments: approving a plan and a finished Workout matching today's plan are a success, a refusal is a warning, and a saved form is a light tap.
  A finished Workout taps only when it arrives while the app is open, as today's card settles its Done check in; opened later, the card just shows Done.
  Choosing, toggling and moving around stay silent.
  A simulator plays none of them, so a change to them is checked on a phone.
- **A button that sends something** ignores every tap until it settles, so nothing goes twice.
- **Waiting** shows nothing for the first 300 ms, then a placeholder shaped like the content for at least 500 ms, so it never blinks, and after 10 seconds says it is taking longer than usual, with a way to carry on.
- **Saving** shows as done at once, since it is stored on the phone, and interrupts only when TrainWise refuses it.
  A saved form shows a brief check beside the new value, with no toast; a form that goes back once it saves, such as a Goal Event or time off, gives the light tap and says Saved to VoiceOver instead.

## Testing

- **Logic** is plain TypeScript with a Vitest spec beside it, which `pnpm --filter mobile tests` and CI run.
  Code that uses the phone's database runs against SQLite in Node, with the same migrations the app runs.
  Vitest does not render components here.
- **Screens and journeys** are Maestro flows in `maestro`, run on a simulator with `pnpm --filter mobile e2e`; CI starts no simulator, so they are on whoever changes the app.
  Each flow opens the app signed out, signs in as one of Clerk's test addresses, which send no email, agrees to the use of health data, connects the fake Intervals.icu and says no to TrainWise learning how the app is used, so it starts on Home; a flow that asks the Coach turns it on first.
- **The bundler** is this checkout's own: `pnpm --filter mobile e2e` asks each running one which project it serves and passes its port as `BUNDLER_PORT`, and stops when none serves this checkout.
  A flow run without it opens the bundler on 8081, which may be another checkout's, so the app runs that checkout's code and its settings, such as which Clerk instance it signs in to.
  Pass `--device <udid>` to run on this checkout's simulator rather than whichever booted first.
  With it, the script passes the simulator's appearance as `THEME`, so screenshots are named `-light` or `-dark`; `-e THEME=<name>` overrides it.
- **Flows share one Athlete**, the usual test address, on one local backend, so a flow must leave nothing that changes what a later flow sees.
  Pain is the case that bites: a Pain Report's Restriction takes the coming days' running or training out of every plan drafted after it, so the flows that report pain, `pain.yaml` and `coach-pain.yaml`, sign up an Athlete of their own.
- **A session synced today makes today's Workout done**, and every Athlete connected to the fake Intervals.icu gets it, as does each new one through its history.
  So `workout-review.yaml` and `activity-question.yaml`, which need today's run or ride still to do, first delete from the fake the sessions earlier runs synced today, and sign up an Athlete of their own, whose day starts clean even after a restart has made the fake forget them.
- **TrainWise asks what is next once for each race**, and `race-recap.yaml` races the same Goal Event all day, so it signs up an Athlete of its own too.
- **The development Clerk instance** must sign people in with an email code alone and allow sign-ups, since the flows that delete an account, ask for consent, report pain, add time off or mobility, move a Workout, review today's session or race sign up a new `maestro-` test address each run.
  Each makes its address with `maestro/scripts/test-address.js`, such as `maestro-pain-<run tag>-<time>+clerk_test@trainwise.dev`, where the run tag is one `pnpm --filter mobile e2e` makes for each run and passes as `RUN_TAG`.
  The instance holds at most 100 Users, so once Maestro exits, pass or fail, the runner deletes through Clerk's Backend API the Users whose address holds its own run tag, and no other, so another checkout's run keeps its Users.
  The local API cannot do it when a flow deletes its account, since it deletes Users at the fake Clerk.
  The runner and the script below read the development instance's `CLERK_SECRET_KEY` from `backend/.env` and refuse a key that does not start with `sk_test_`, so they never reach production; without one, the run leaves its Users behind.
  A run that is killed leaves them too, as do a bare `maestro test`, which passes no run tag, and trying something by hand.
  So `pnpm --filter mobile e2e:clean-users` deletes every test User, one with a `+clerk_test` address, made more than 15 minutes ago, leaving those another checkout's run may still be using, and `--list` only counts them.
  Neither ever deletes the shared `maestro+clerk_test@trainwise.dev`, a User a Synthetic Athlete belongs to in `backend/.env`, or an address without `+clerk_test`.
- **A day's Check-in is decided once**, so the Check-in flow runs on a backend reset with `pnpm env:reset backend`.
- **How a screen looks** is checked by eye: `pnpm --filter mobile e2e:gallery` photographs the gallery in both themes, at the default text size and at iOS's largest, into `mobile/screenshots`.
  It changes the text size of the booted simulator, so run it with only one booted, and look at every picture.

## Not built yet

Each of these arrives with the first feature that needs it: notifications sent from the server rather than posted by the phone, Health Connect on Android, Live Activities, and connecting a watch directly rather than through Intervals.icu.

## Where to start

| Path            | What it holds                                                     |
| --------------- | ----------------------------------------------------------------- |
| `src/app`       | The screens, one file per route, and nothing else                 |
| `src/ui`        | The building blocks every screen is made from                     |
| `src/db`        | The phone's database: its tables, migrations and live queries     |
| `src/update`    | The Update that copies what changed from the API                  |
| `src/outbox`    | The outbox, and what each Command does to the phone's tables      |
| `src/<feature>` | A feature's logic and words, beside its specs, such as `src/plan` |
| `maestro`       | The end-to-end flows                                              |
| `app.config.ts` | The app's name, identifiers and native configuration              |
