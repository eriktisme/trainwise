# Mobile

The TrainWise app, for iOS and Android.

It is an Expo app: React Native, with Expo Router turning each file in `src/app` into a screen, and Uniwind compiling Tailwind classes into native styles.
It runs as a development build rather than in Expo Go, because the native modules TrainWise needs, such as Apple Health, are not in Expo Go.

## What you will find

- `src/app`, the screens, one file per route, with `_layout.tsx` as the root that starts Sentry and Clerk.
- `src/api`, how the app calls the API as the signed-in person.
- `src/ui`, the building blocks every screen is made from, such as `Screen`, `Text`, `Button`, the tab bar and the TrainWise mark, and `src/app/gallery.tsx`, a screen that shows them all in development builds.
- `src/db`, the phone's own database: its tables, their migrations and the hook screens read it with, described under [Working offline](#working-offline).
- `src/update`, the Update that copies what changed from the API into that database, whether one is running, and the status line that says when the phone's data is not current, described under [Working offline](#working-offline).
- `src/outbox`, the outbox that keeps each change the Athlete makes until TrainWise answers it, described under [Sending changes](#sending-changes).
- `src/activities`, how an Activity reads on screen, in a list and on its own screen, `trainwise://activity/<id>`.
- `src/goal-events`, the Athlete's Goal Events on the phone: their applies, the form's checks and what each of its actions does, and how one reads on screen, described under [Goal Events](#goal-events).
- `src/home`, what Home shows: today in the Season Plan, the week at a glance and the training done, described under [Home](#home).
- `src/apple-health`, reading sleep, resting heart rate and HRV from Apple Health and sending a summary of each day, described under [Apple Health](#apple-health).
- `src/readiness`, today's Readiness on Home and its own screen, part by part against the Usual Range, and today's Check-in on its card, described under [Readiness](#readiness).
- `src/condition` and `src/analytics`, Fitness, Fatigue and Form, and hours by Sport, worked out on the phone, described under [Fitness and Fatigue](#fitness-and-fatigue).
- `src/charts`, the charts, drawn with react-native-svg, described under [Charts](#charts).
- `src/availability`, when and how much the Athlete can usually train, and its form, described under [What and when you train, and time off](#what-and-when-you-train-and-time-off).
- `src/sports`, the Sports the Athlete chose to train, their Chosen Sports, and the form that ticks them, described in the same section.
- `src/time-off`, the Athlete's time off, Interruptions in code, its form and what the plan will do with it.
- `src/plan`, the Season Plan on the phone: the Plan tab's Season and Week views, the Draft waiting for approval, what it changes and what it gives up, each Workout's own screen, and the Proposals waiting with their card and screen, described under [The Season Plan](#the-season-plan).
- `src/weekly-review`, the Weekly Review, its row in Waiting for you and its screen, described under [Weekly Review](#weekly-review).
- `src/notifications`, the Notifications that tell the Athlete something waits, such as a Proposal, described under [Notifications](#notifications).
- `src/tabs`, the app's tabs, the route each opens and the bar every tab shares, with the mark, the bell and the avatar, described under [Tabs](#tabs).
- `src/waiting`, Waiting for you, everything that waits for the Athlete's answer or attention, which the bell opens, described under [Waiting for you](#waiting-for-you).
- `src/coach`, the Coach tab and its Conversations, described under [The Coach](#the-coach).
- `src/format`, how every number and date reads, described under [Numbers and dates](#numbers-and-dates).
- `src/product-events` and `src/flags`, what the app tells PostHog and the feature flags it reads from there, described under [Product events and feature flags](#product-events-and-feature-flags).
- `src/global.css`, which loads Tailwind, Uniwind and the Quiet design system.
  Quiet's tokens, every colour the app draws in light and dark and the type, spacing and corner scales, live in `packages/brand/src/quiet.css`, which the brand book shows.
- `maestro`, the end-to-end flows, which drive the built app on a simulator.
- `app.config.ts`, the app's name, identifiers and native configuration, from which Expo generates the `ios` and `android` projects.
- `assets`, the home-screen icon and the splash screen's mark, the Intervals mark from `@repo/brand`.
  `scripts/icons.mjs` renders each PNG from its SVG in `packages/brand/src/logo`, so change the mark or its colours there and run `pnpm icons`, rather than editing a PNG.
  iOS gets a light, a dark and a tinted icon, Android an adaptive icon with a themed one, and the splash follows the theme on the page colour from `packages/brand/src/quiet.css`.
  A new icon or splash shows only after a new build, `pnpm ios`.

## Running it

You need Xcode for iOS or Android Studio for Android.

```bash
pnpm --filter mobile ios       # builds a development build and opens it in the iOS simulator
pnpm --filter mobile android   # the same on an Android emulator
pnpm --filter mobile start     # only the bundler, for a development build already installed
```

`pnpm ios` and `pnpm android` first write the native project from `app.config.ts` with `expo prebuild`, so a build always carries the current icon, permission texts and config plugins.
Building an `ios` folder generated before such a change once shipped the old icon, and crashed at launch because the tracking permission's text was missing from `Info.plist`.

To run the end-to-end flows, install [Maestro](https://maestro.dev), start the app on a simulator and the backend with `pnpm env:start backend`, then:

```bash
pnpm --filter mobile e2e
```

### On your own iPhone

A development build goes on your own iPhone with a free Apple ID, so you can use TrainWise in real training before it is in the App Store.
Apple lets a build signed this way run for 7 days, so you reinstall it once a week.

Once, on the Mac and the phone:

1. In Xcode, open Settings, then Apple Accounts, and add your Apple ID.
   It shows as a Personal Team.
2. Select that team, choose Manage Certificates, and add an Apple Development certificate.
3. Plug the iPhone into the Mac, unlock it and tap Trust.
4. On the iPhone, open Settings, Privacy & Security, Developer Mode, turn it on and restart.
   After the restart, tap Turn On.
   The switch only appears once the phone has been connected to Xcode.

Then start the backend so the phone can reach it, on a Wi-Fi network you trust, such as your own at home:

```bash
pnpm env:start backend --lan
```

`--lan` lets the local API listen on the Mac's address on the network as well as on the Mac itself, and `pnpm env:info --json` shows that address as the API's `lanUrl`.
While it is on, anyone on the same Wi-Fi can reach your local API, so never use it on a café's, an office's or any other shared network.
The database stays on the Mac only.
The next `pnpm env:start backend` without `--lan` puts the API back on the Mac alone, on the same port and with the same data.

With the backend running and the phone plugged in and on the same Wi-Fi as the Mac:

```bash
pnpm --filter mobile ios --device   # pick the iPhone from the list, and the Personal Team if asked
```

Expo registers the phone and the app with your Personal Team, builds the app, installs it and starts the bundler.
The first time, iOS will not open an app from a developer it does not know.
Open Settings, General, VPN & Device Management, tap your Apple ID under Developer App, and trust it.
When TrainWise asks to find devices on your local network, allow it: that is how it reaches the bundler and the API on the Mac.
If you tapped Don't Allow, turn TrainWise on under Settings, Privacy & Security, Local Network.

Sign in as you would on the simulator: sign-in talks to Clerk over the internet, not to the Mac.
Once the phone reaches the API, a pull down on Home shows "Updated at" and a time under the bar for a moment; when it cannot reach it, the bar says Offline.
If Google sign-in fails on the phone but works on the simulator, set the app's App ID Prefix on Clerk's Native applications page to your Personal Team's ID, which the build prints as it signs.

The app learns the API's address once, when the bundler starts, from `pnpm env:info --json`.
When the Mac joins another Wi-Fi network, its address changes, so stop the bundler and start it again, with the phone on the same network:

```bash
pnpm --filter mobile start   # the bundler alone, for the build already on the phone
```

The backend can keep running: it listens on every network the Mac is on, and `pnpm env:info --json` reports the new address.

Each week, when the app stops opening, plug the phone in and build it again:

```bash
pnpm --filter mobile exec expo prebuild --clean --platform ios
pnpm --filter mobile ios --device
```

The first command regenerates `ios` without a team, because Expo only lets Xcode renew the expired profile when the native project has none.
For the same reason, leave `ios.appleTeamId` unset in `app.config.ts` while signing with a free Apple ID.

A free Apple ID cannot use TestFlight or the App Store, Sign in with Apple, or push notifications, according to Apple's [supported capabilities](https://developer.apple.com/help/account/reference/supported-capabilities-ios).
It signs up to 3 devices, 3 apps on each and 10 app identifiers in a week.
That table lists HealthKit as available to a free Apple ID, so a paid account waits until the app needs one of the things above.

#### A Release build for real training

A development build needs the bundler on the Mac, so it stops working once you leave the house.
A Release build carries its JavaScript inside the app, so it works anywhere, and talks to the production API and the production Clerk instance:

```bash
EXPO_PUBLIC_API_URL=https://api.trainwise.dev \
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=<the production publishable key, pk_live_...> \
pnpm --filter mobile ios --device "<your iPhone's name>" --configuration Release
```

Without `SENTRY_AUTH_TOKEN`, which only a build on EAS has, the build skips uploading source maps to Sentry.
`app.config.ts` decides that when it writes the native project, which `pnpm ios` does before every build.
Name the iPhone, as Settings, General, About shows it, because the list to pick it from only appears in an interactive terminal.

Like the development build, it runs for 7 days with a free Apple ID.
Both use the same app identifier, so installing one replaces the other on the phone.

## Settings

The app reads these at build time, from the environment or `mobile/.env`, which git ignores.
`mobile/.envrc.example` fills the same values from the `TrainWise` vault in 1Password instead: copy it to `mobile/.envrc`, which git ignores too, run `direnv allow`, and keep the 1Password CLI signed in; a value it sets wins over `mobile/.env`.
[`backend/first_deploy.md`](../backend/first_deploy.md) keeps each value in that vault.

| Variable                                 | What it is                                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`      | The Clerk instance people sign in to; required, the app will not start without it                                                                       |
| `EXPO_PUBLIC_API_URL`                    | Overrides the API; an EAS build uses `api.trainwise.dev`, development the local API                                                                     |
| `EXPO_PUBLIC_SENTRY_DSN`                 | Where crashes are reported; without it, nothing is sent                                                                                                 |
| `EXPO_PUBLIC_POSTHOG_KEY`                | The PostHog EU project's key; without it, PostHog stays off and every flag is off; when it sends is under [When events are sent](#when-events-are-sent) |
| `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY` | `1` lets iOS wake the app for new Apple Health data; only with a paid Apple team                                                                        |
| `SENTRY_ORG`                             | The Sentry organization an EAS build uploads source maps to                                                                                             |
| `SENTRY_PROJECT`                         | The Sentry project an EAS build uploads source maps to                                                                                                  |
| `SENTRY_AUTH_TOKEN`                      | The token for that upload, kept as an EAS secret, never committed                                                                                       |

## Signing in

People sign in with Clerk's native screens, `AuthView`, which offer what the Clerk dashboard enables, such as Google and email.
Sign in with Apple is off until there is an Apple Developer team: its entitlement needs a signed build, even on the simulator.
To turn it on, set `ios.appleTeamId` and remove `appleSignIn: false` from the Clerk plugin in `app.config.ts`; the App Store requires it beside Google.
The root layout shows `sign-in` to anyone signed out and the `(app)` group to anyone signed in, so no signed-in screen checks for itself.
`callApi` in `src/api/client.ts` calls the API with the person's current Clerk session token, and checks the answer against its [`@repo/contracts`](../packages/contracts/README.md) shape.

The Clerk instance needs, once, in its dashboard:

1. **Native applications**: the Native API turned on, and the app registered as `dev.trainwise.app`.
2. **API keys**: the publishable key, which goes in `mobile/.env` as `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.

Native components need a development build, so sign-in does not work in Expo Go.

## Connecting Intervals.icu

Every Activity reaches TrainWise from Intervals.icu, so setup starts there: a signed-in Athlete who has not connected it sees only `connect-intervals`, the first step of setup, until they do.
`src/providers/connected-stack.tsx` holds the tabs and the Intervals.icu screen behind that step, and a Synthetic Athlete, whose training is made up, is never held there.
With no answer from the API, such as with no signal, nothing is held back, and after 4 seconds it stops waiting.
It asks again when the Athlete comes back to the app.

Connect opens Intervals.icu in the system's sign-in sheet, `openAuthSessionAsync` from `expo-web-browser`, which on iOS is `ASWebAuthenticationSession`.
Intervals.icu returns to the API, which sends the sheet on to `trainwise://connect-intervals`; the sheet catches that link, closes, and the app hands the code to the API, which finishes connecting on the server, as [`providers`](../backend/domain/contexts/providers/README.md) describes.
The phone never holds an Intervals.icu token.
Closing the sheet, saying no, or an error each bring the connect screen back with why, and Try again.

Connecting starts the Import of the Athlete's history, as [`providers`](../backend/domain/contexts/providers/README.md#importing-history) describes, and Home shows how far it has got as its arriving state, described under [Home](#home), until it is done.
`ImportNotice` in `src/providers/import-notice.tsx` shows a failed Import under Home's title, from the phone's database, so it shows with no signal too: it says how many came in and to connect again for the rest.

`trainwise://intervals` shows whether Intervals.icu is connected and since when, and disconnects it.
Connections in the account menu links to it, saying Connected or Connection lost.
A lost Connection, one Intervals.icu stopped accepting, keeps the Athlete in the app with the training they have, and `LostNotice` in `src/providers/lost-notice.tsx` says on Home that nothing new arrives until they connect again, which the Intervals.icu screen offers.
Each answer is kept in the phone's database, `intervals_connection`, so with no signal Home's notice goes by the last one it had, and shows nothing if it never had one.
With no answer from the API it says it could not check, with Try again, rather than offering to connect.

The local API talks to a fake Intervals.icu, whose consent page has Approve and Deny, so `maestro/connect-intervals.yaml` connects and disconnects with no account anywhere.

## Connecting Hevy

An Athlete who lifts with Hevy connects it from Connections in the account menu, on `trainwise://hevy`, through Hevy's own sign-in, as Intervals.icu connects: the API answers where to send them, iOS's sign-in sheet opens Hevy, and Hevy's return closes it on `trainwise://hevy`, `HEVY_RETURN_URL` in `src/providers/approval.ts`.
The phone hands the code and state to the API, which exchanges them with the client secret and keeps both tokens sealed, as [`providers`](../backend/domain/contexts/providers/README.md#sending-strength-sessions-to-hevy) describes, so no token ever reaches the phone.
Closing the sheet or saying no there says why it is not connected, and connecting shows the saved confirmation beside Connected.
Disconnecting asks first, then waits while TrainWise empties its routines in Hevy.

Hevy is optional, so setup offers it without asking for it: an Athlete who ticks strength in setup's third step goes on to `setup-hevy`, which connects Hevy or lets them say Not now, and then to the last step.
An Athlete with Hevy already connected, or one who chose no strength, goes straight on.

A strength Workout's screen and today's card say where it stands with Hevy, from its Delivery in `workout_deliveries`: In Hevy, Waiting to go to Hevy, or Not in Hevy with why, such as a free account already holding its 4 routines.
Without a Delivery, such as when Hevy is not connected or the Workout is not one of the next two, it stays in the app.
`maestro/connect-hevy.yaml` says no at the fake Hevy, then connects and disconnects; `maestro/setup-hevy.yaml` skips the setup step, then connects from it.

## Apple Health

An Athlete whose watch does not reach Intervals.icu, such as an Apple Watch, still gets Readiness from what their iPhone holds.
Apple Health can be read only on the phone, so the app reads it and sends TrainWise one summary a day of each measure, never the raw samples, as [the `wellness` context](../backend/domain/contexts/wellness/README.md#wellness-from-the-phone) takes them.

Apple Health's row in Connections opens `trainwise://apple-health`, which shows only on a phone that has Apple Health.
Nothing asks for it at sign-in: iOS's own sheet asks for sleep, resting heart rate and heart-rate variability, read only, the moment the Athlete taps Turn on Apple Health.
The screen says why TrainWise wants each one, and which source Readiness uses: Intervals.icu when both have a morning, unless only Apple Health has the two weeks a Usual Range needs, as [the engine README](../backend/domain/engine/README.md#readiness) decides.
Readiness's card and screen lead to it on an iPhone when Readiness has no wellness at all: to turn it on, or, when it is on, to see what has arrived.
The screen says that what the phone reads goes to the account signed in on it.

- **What arrived, not what was refused.** iOS never tells an app which kinds the Athlete refused, so once on, the screen shows the newest day TrainWise accepted of each, and for a kind with nothing yet, that the watch may not record it or TrainWise may not be allowed, with where in the Health app to allow it.
  While summaries wait to go, such as with no signal, it says they are on their way instead.
  Turning it on stays busy until the first read has been sent, so it never says nothing arrived while it goes.
- **Off.** Turning it off stops iOS waking the app for it, and only then reading and sending, and says that what TrainWise already received stays and still counts for the days it covers.
  Only the Health app can take away TrainWise's access itself.
  Turning it on again sends the whole window again, so nothing missed while it was off stays missing.

`apple_health` keeps whether it is on and since when, a row only this phone holds, since iOS asks on the phone alone.

### Reading and sending

`readAppleHealth` in `src/apple-health/apple-health.ts` reads the 43 days Readiness reads, today and the 42 before, at the start of every Update, so what it found goes with that Update's send.
That is when the app opens or comes to the front, on a pull to refresh, when the system wakes it for an Update, and when Apple Health says it has something new.
For that, `wakeForHealth` asks iOS for background delivery of the three kinds, which lets iOS wake the app even after it was closed.
iOS decides when that happens, so a night can arrive later than the Athlete wakes; opening the app always reads it.
iOS keeps asking to wake the app after it closes, so signing out or erasing the account, which closes the person's database, stops it, and no one's Health data reaches another person's account.
Apple Health is sealed while the phone is locked, so a read then does nothing, says nothing, and the next one catches up.
Reading at most every 30 seconds, unless Apple Health said it changed, keeps the Import's Updates every few seconds from reading it each time.
The Athlete opening the app reads it whatever the last read in the background was, since that read may have held back the night they woke from.

`summarise` in `src/apple-health/summaries.ts` works out each day's value:

- **Sleep**, the seconds asleep of the night, read from one source, so one source's moments awake are never filled with another's sleep: an Apple Watch first, else the source that recorded the most.
  Stretches of that source less than two hours apart are one night, and only the main night counts, the longest for that morning, never a nap during the day, so a nap never changes a morning already judged.
  A night belongs to the morning the Athlete woke on, so sleep that ends from 18:00 on counts towards the next morning.
  An app can write a night in parts, so this morning's night is sent only on an Update the Athlete opened the app for, as the API's `foreground` Update decides today's Check-in, or two hours after its last stretch ended.
  So a wake at 02:40 after a stretch that ended at 02:30 sends nothing, and today's Check-in is never decided on half a night.
- **Resting heart rate**, the mean of the day's, in beats per minute.
- **HRV**, the mean of the SDNN readings taken asleep that night, in milliseconds; on a day with no night, the mean of the whole day's, once the day has ended.
  Apple Health measures SDNN and Intervals.icu usually RMSSD, which give different numbers, so the two are sent and judged as different measures and never compared.

Each value belongs to the local day where it was recorded, from the time zone Apple Health keeps with most samples, or where the phone is without one, so travelling never moves the days already sent.

`saveSummaries` in `src/apple-health/sending.ts` then saves only what TrainWise does not have yet as `recordWellness` Commands, through the outbox like any change, so it waits with no signal and is sent again after a failure.
A long history goes in Commands of at most `WELLNESS_BATCH_LIMIT` values, oldest day first.
`apple_health_sent` holds each value TrainWise accepted, written by `COMMAND_ACCEPTS` in `src/outbox/commands.ts` in the same transaction as the answer, since no Update brings it back.
A value still in the outbox counts as known too, so a read never sends it twice; a refused one counts until the Athlete dismisses it, and is then sent again.
One the Athlete discards as stuck is kept there, not as accepted, so it is not sent again until it changes, and the screen never counts it as received.
A day is never later than today on the phone, so TrainWise never refuses it as a day not yet begun.

The library is `@kingstinct/react-native-healthkit`, set up through its config plugin in `app.config.ts` with the words iOS shows when it asks.
Background delivery needs an entitlement of its own, which a free Apple ID's Personal Team may not sign, so it is on only in a build made with `EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY=1`, for a paid Apple Developer team.
An EAS build reads it as an EAS environment variable, which must be set there for that build, since `mobile/.env` never reaches EAS.
Without it, the app reads Apple Health when it opens and when the system wakes it for an Update, and never asks iOS for background delivery.
A simulator has the Health app, so add sample sleep, resting heart rate and HRV there to try it.

## Thresholds and Zones

Every Zone is set from a Threshold, so a wrong one makes each workout too easy or too hard.
TrainWise copies them from Intervals.icu and never changes them itself, as [`athletes`](../backend/domain/contexts/athletes/README.md#thresholds-and-zones) explains, so wherever the app shows one, a tap opens Intervals.icu's settings, in the browser, to change it there.
Such a row ends in an arrow out of a box rather than a chevron, since it leaves the app; a Synthetic Athlete, with no Intervals.icu, gets no tap at all.

Connecting leads straight on to `check-thresholds`, the second of three steps of setup, and only then: the guard that holds a not-yet-connected Athlete on `connect-intervals` sends them on to it once they are connected.
The Thresholds follow the connection by a few seconds, so the screen updates the phone every few seconds until they arrive, with `useUpdatesUntil` from `src/update/keep-updating.ts`.
It waits for ones copied after the connection's `connectedAt`, so after a reconnect it never offers the ones from before as the ones to check.
Until they come, the list's place holds a placeholder shaped like it.
After about 10 seconds the screen says it is taking longer than usual, and Carry on moves past it; it keeps asking, every half minute after the first, and the Thresholds fill in by themselves when they arrive, or the nightly run copies them anyway.
Above them it shows how the Import of the Athlete's history is going, with Home's `ImportNotice`, once that progress has reached the phone and while it runs.

`trainwise://profile`, Your profile in the account menu, shows them all from the phone's database, with every zone Intervals.icu has: pace zones for running, power zones for cycling, and heart rate zones for both, in beats per minute.

Intervals.icu keeps each zone as its top, a share of the threshold for pace and power, and beats per minute for heart rate; the zone below's top is where it starts.
The app treats each top as belonging to its own zone, rounded to a whole watt, beat or second a kilometre, so the next zone starts one unit past it, such as Z2 at 137–186 W and Z3 at 187–223 W.
That rule is reasoning, not documented: Intervals.icu's docs do not say, and the nearest a source comes is a forum answer calling 144 bpm "the top of Z2".
Pace is in minutes per kilometre only; the app has no miles yet.
A zone named like "Zone 5a" takes its badge from the name, Z5a, rather than from its place, and VoiceOver reads each zone's name once and its band in words.

### A new Threshold

When recent rides or runs show a Threshold has moved, TrainWise proposes the new one, as [`planning`](../backend/domain/contexts/planning/README.md#threshold-proposals) explains, so workouts stop being set from an old number.
It is a kind of Proposal, so it shows the same way: a card in [Waiting for you](#waiting-for-you), the Plan tab and Your profile, from board B on the design canvas, with the value was and now, why, how much each zone moves, how many planned Workouts it sets, and Approve and Decline.
Its card opens `trainwise://threshold-proposal/<id>`, which lists each Activity that shows it against the Threshold now, and each zone's top before and after.
The phone keeps them in `threshold_proposals`, replaced whole from each Update's last page, with `confirmed_threshold_proposals` for the outbox's replay, through `src/thresholds/proposals.ts`; `thresholdProposalView` in `src/thresholds/proposal-view.ts` puts one in words.

- **Approving changes nothing in TrainWise.** TrainWise copies every Threshold from Intervals.icu, so approving opens a sheet, `trainwise://threshold-approved/<id>`, whose numbered steps say to set the value at Intervals.icu, where threshold power is called FTP, and Open Intervals.icu goes to its settings.
  The next Sync brings the new value in and TrainWise redrafts the plan for the Athlete to approve.
- **The reminder.** TrainWise stops sending a Proposal once it is answered, so the phone keeps its own copy of each approval in `threshold_reminders`, which only the phone writes, and shows "Approved. One step left." in the card's place until the Threshold it copies from Intervals.icu changes from the value approved against, or for 14 days.
  Each copy names its `approveThresholdProposal` Command, so one TrainWise refuses stops showing at once and goes with the next Update.
- **A Synthetic Athlete** has no Intervals.icu, so approving one skips that step and keeps no reminder.
  With no answer from TrainWise yet, `leavesStepAtIntervals` goes by the connection the phone remembers, so no signal never reads as synthetic.
- **Declining** says the Threshold stays and that TrainWise asks again only once 3 more Activities show it has moved.

Approving and declining save at once with no signal, as every Command does.
`maestro/threshold-proposal.yaml` uploads three strong rides to the fake Intervals.icu, then reads the Proposal in Waiting for you and on its screen, approves it, and checks the reminder stays.

## The account menu

The avatar at the right of every tab's bar opens `account`, a sheet with Your profile, What you train, When you can train, Time off, Coach, Connections, Sign out, and Delete my account.
Connections opens `connections`, which lists each Provider, Intervals.icu, Hevy and, on a phone that has it, Apple Health, with whether each is connected, so the sheet stays short as Providers are added.
The sheet's row says how many Connections were lost, else how many work, from `src/providers/connections.ts`.
A Provider's screen opened from there links back to Connections, and from anywhere else back to Home.
It shows the picture from Clerk, with the person's initials under it, so a picture that never loads leaves the initials.
Sign out only asks Clerk to sign out; the phone keeps its database, as [Working offline](#working-offline) explains.

### The Coach's settings

Coach opens `coach-settings`, where the Athlete chooses how the Coach reaches them and what it does without asking, their [Coach Settings](../GLOSSARY.md), as section 5.3 of the [product brief](../PRODUCT.md) asks.
`src/coach-settings/coach-settings-form.tsx` draws one list, the direction Erik chose on the [design canvas](https://claude.ai/artifact/PsA6sHxUFGQu2QVkJuRDEK):

- **Notifications.** Proposals, Insights, questions after an Activity, Check-ins, the Weekly Review and a daily reminder, each on or off, and the reminder's time.
  Turning Check-ins off leaves the Check-in waiting on Home.
- **Quiet hours,** on or off, from one time until another, on the phone's own clock.
- **What the Coach may do on its own:** look at Activities, which is what asks the question after one, and prepare Proposals, for a missed Workout, a Threshold that moved or an Insight that calls for a change; the backend follows both, as [`athletes`](../backend/domain/contexts/athletes/README.md#coach-settings) describes.
- **What always waits for approval:** changing the plan, sending Workouts to the watch and changing Goal Events, drawn locked, never as switches.

A notification for something the Coach no longer does on its own shows as off and cannot change, with a line saying why, so turning off preparing Proposals turns off their Notifications too.
Each change saves at once as one `setCoachSettings` Command naming only what changed, with the brief check and light tap of a save beside the section it changed, so it works offline and a second phone follows with its next Update; offline, a note says the other phones follow once this one is back online.
A time saves once its wheel comes to rest or closes, so turning it sends one Command.
Until the Athlete changes one, the phone holds none and uses `DEFAULT_COACH_SETTINGS`.
Whether this phone may notify at all stays the phone's own: when it may not, a note says so with Open Settings, and turning on a kind of Notification asks, once, if the phone has not asked yet.
`maestro/coach-settings.yaml` walks it.

### Deleting an account

An Athlete can erase everything TrainWise keeps about them, as [erasing an account](../backend/domain/erasure/README.md) describes.
Delete my account opens `delete-account`, which lists what goes, in the Athlete's words, and asks twice: Delete my account, then iOS's dialog, as deleting a Conversation asks, with Cancel and Delete.
It is open whether or not Intervals.icu is connected, and swiping back is off while it works.

Erasing happens on the server, so it is the one thing in the app that waits on the network: with no connection it says so and sends nothing.
Before it sends, the app stops syncing and stops sending product events, so no change, Update or event reaches the server while the account goes, and notes on the phone, outside the person's own file, whose erasure began.
While it runs, the screen shows Deleting your account in place of the buttons.
If TrainWise could not finish, such as when Intervals.icu did not answer, it says so, with the wait the server asked for and Try again, which carries on where the server stopped.
Any other refusal counts as not finished too, since only a 403 means a Synthetic Athlete, which is never deleted this way, and the screen says so.
Cancel starts syncing again, as does Keep my account, which shows beside Try again after a failed attempt.

Once TrainWise answers that the account is erased, the app signs out and deletes the phone's own database file for that person, and the sign-in screen says the account is deleted until someone signs in again.
An answer of signed out counts as erased only when Clerk itself says the session or the User is gone; otherwise the phone keeps its file and the screen says it is not finished.
If the answer never arrives, because the app was killed or the connection dropped after the server finished, the note stays: at the next launch, or when who is signed in changes, a person it names who no longer has a session has their file deleted and the sign-in screen says the account is deleted.
So signing out after an erasure that began and never finished deletes the file too; what it held is still on the server for as long as the account is.
The decision logic lives in `src/account/erasure.ts`, with its spec, and `maestro/delete-account.yaml` walks through it.
The confirming button uses the `danger` colour, red in both themes, which its label reads on at 6.5:1 in light and 6.9:1 in dark.

## What and when you train, and time off

A plan has to fit the Athlete's life, so they say what they train, their Chosen Sports, when they can usually train, their Availability, and add time off, which the code calls an Interruption, as [`GLOSSARY.md`](../GLOSSARY.md) does.
The rules behind them are in the [`athletes` context's README](../backend/domain/contexts/athletes/README.md#availability-and-interruptions), and each form follows them, in `src/sports/rules.ts`, `src/availability/rules.ts` and `src/time-off/rules.ts`, so it says what is missing before TrainWise would refuse it.

- `trainwise://availability` edits the hours a week, the days and times of day, the days with room for two sessions, and the gym, saved as a whole with `setAvailability`.
  Saving keeps the form in place with what was saved, and shows the saved confirmation described under [How the app feels](#how-the-app-feels).
- `trainwise://setup-availability` is the same form as the fourth and last step of setup, after choosing what to train, and leads on to Home, with the Import's progress above it.
  `src/providers/connected-stack.tsx` sends an Athlete with Intervals.icu connected back to it until they save, but only once the first Update shows nothing was saved, so a reinstalled phone is never sent there.
- `trainwise://sports` chooses what the Athlete trains, their Chosen Sports: Run, Ride or both, and whether strength goes alongside, saved as a whole with `chooseSports`.
- `trainwise://setup-sports` is the same choice as the third step of setup, after checking the Thresholds.
  Until the Athlete has chosen, it ticks each Sport they trained at least twice in the last twelve weeks, and each with a Goal Event still ahead, by the rule in `src/sports/rules.ts`; while the Import has brought nothing yet, it says the history is arriving.
  The same guard sends a connected Athlete there before Availability, so an Athlete who set up before this step existed is asked once, on its own, and lands back on Home.
  Until a phone's first Update, such as after a reinstall, on a second phone or on upgrading to the build with this step, it shows `first-update`, a loading screen, rather than Home, so it asks only once TrainWise says there is no choice, and never opens tabs a guard would take away again: tabs taken away underneath leave their bar catching taps on the screen that replaces them.
  The migration that added the Chosen Sports counts an upgraded phone as not yet updated for that reason.
- `trainwise://time-off` lists time off, now and coming up, then past, and adds, changes, ends or removes it.
  The account menu links to all three editors.

Time off asks for a type, dates and, for an illness, injury or surgery, what the doctor allows, never a diagnosis or a note.
Only those types may run until the Athlete is cleared; a holiday, travel or a busy period always has dates.
Ending one keeps it with its last day, and only makes it shorter, so it is offered only once it has started.

Before saving, the form says what the plan will do, such as "No running from 3 to 17 March. Easy cycling only, up to 45 minutes a day."
`src/time-off/preview.ts` writes it from the Training Engine's rules in [`backend/domain/engine/README.md`](../backend/domain/engine/README.md#interruptions-and-restrictions), not from the engine itself, which the phone cannot run.
Time off with no Restriction, or until cleared, plans nothing; a Restriction is never broken; nothing missed is made up; and the first 7 days back after an illness, injury or surgery are easy, as are the first 3 after a holiday or travel of 3 days or more, or a busy period of that length the Athlete chose to ease back in from.
The preview's spec checks those facts, the Sport, the 45-minute cap and the number of easy days, so a change to the engine's rules is a change here too.
An illness, injury or surgery cannot be saved until the Athlete says what their doctor allows, with nothing chosen for them, and No limits is a choice of its own.
Time off added by mistake can be removed, which deletes it everywhere; ending it is for time off that happened.

Both screens wait for the phone's first Update, so a reinstalled phone never offers an empty form over what the Athlete saved before.
With no signal, or when TrainWise asks the phone to slow down, they offer to fill it in anyway, and say that saving replaces what was saved before.
If what was saved arrives while the Athlete is filling it in, the form starts again from it, so a save never overwrites it unseen.

## Product events and feature flags

TrainWise counts how Athletes use the app, so activation and retention can be measured, and turns a new feature on for one Athlete before everyone, without a new build.
Both come from PostHog EU Cloud, at `eu.i.posthog.com`, in `src/product-events/posthog.ts`.
Without `EXPO_PUBLIC_POSTHOG_KEY`, as in a build with no key in `mobile/.env`, nothing is sent and the app behaves exactly as before; the key goes in `mobile/.env` and in EAS, as Sentry's DSN does.

### When events are sent

There is no consent screen and no switch in the app; the iPhone's own tracking setting decides, in one place, `sendsProductEvents` in `src/product-events/gate.ts`.
A release build sends events only while Settings, Privacy and Security, Tracking allows it for TrainWise, or has never been asked about.
When it is off, or a parent or a profile restricts it, which iOS reports as denied, the app sends nothing at all: no event, no identify and no screen view, and PostHog stays opted out.
The app reads the setting with `getTrackingPermissionsAsync` from `expo-tracking-transparency`, which never shows the prompt, and never asks; it reads it again each time it comes to the front, so a change in Settings counts without a restart.
The tracking usage description, set through the plugin in `app.config.ts`, says TrainWise does not track anyone across other companies' apps.
A development build always sends, whatever the setting, since only the owner has one and it reaches the production project.
Every event carries a `build` property, `development` or `release`, so that testing can be left out of a count.

Feature flags load whatever the setting, since asking for them sends only the Clerk user ID they are evaluated for: while events are off, identifying the person changes which flags PostHog answers and sends no event.

TrainWise's server follows the same setting, so turning tracking off stops what the server would send about the Athlete too.
The app reads the setting at launch and each time it comes to the front, with or without a PostHog key and in a development build too, and saves the `setTrackingChoice` Command, `granted`, `denied` or `undetermined`, whenever it differs from the one it last saved for the signed-in person, which it keeps in the key-value store; it goes out with the outbox like any other change, as [Sending changes](#sending-changes) describes.
So the server hears of a change once the app is back in front and has signal, and nothing more while the setting stays as it is.
The Athlete did not make this change, so it never counts among the changes waiting, under Home's title or in `ChangesNotice`; `NOT_COUNTED` in `src/outbox/outbox.ts` leaves it out, though one stuck still shows its card, since it holds back the changes behind it.
The server counts an Athlete whose app never sent one as denied, and never sends anything about a Synthetic Athlete, as [the `athletes` context](../backend/domain/contexts/athletes/README.md#tracking-choice) describes.
Android has no such setting, and `expo-tracking-transparency` reports it as granted, as the gate above already reads it.

### What is sent

Events are tied to the Clerk user ID: the app identifies the Athlete when their phone database opens, and forgets them, with PostHog's `reset`, when it closes, on signing out or deleting the account.
Nothing is sent until the API has said, through `GET /v1/me`, that the Athlete is real, so a Synthetic Athlete sends nothing; the answer is kept while they stay signed in, so a launch with no signal still knows.
An event never carries a health value, a Coach message, a Workout, a name or an email; its only properties are a few fixed words, which `ProductEvents` types.
PostHog adds the app's version and the phone's system, language and time zone to each event; GeoIP is off, so no location is worked out from the phone's address.

| Event                   | When                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `signed_in`             | Someone signs in, rather than opens the app still signed in                                |
| `connected_intervals`   | Intervals.icu answers that the Connection is made                                          |
| `import_finished`       | An Update brings an Import that finished in the last day, once for each Import             |
| `season_plan_accepted`  | The Athlete accepts a Draft                                                                |
| `proposal_accepted`     | The Athlete accepts a Proposal, with `kind` `plan` or `threshold`                          |
| `proposal_declined`     | The Athlete declines one, with the same `kind`                                             |
| `coach_asked`           | The Athlete sends the Coach a message, in a new Conversation or an open one; not Try again |
| `opened_on_workout_day` | The app comes to the front on a day the Season Plan holds a Workout, once a day            |
| `$screen`               | A screen opens, named by its route pattern, such as `/conversation/[id]`, never an ID      |

A new event is one line in `ProductEvents` and a `tell` where it happens.

### Feature flags

A feature that is not ready for everyone waits behind a flag, which PostHog turns on for one Athlete first and then for everyone.
`src/flags/flags.ts` keeps the last answer PostHog gave in the phone's key-value store, so a flag holds offline and after a restart; a flag is off until PostHog has said it is on, and a failed answer changes nothing.
The app asks PostHog again at launch, when the Athlete is identified and after every Update that worked, so a flag turned on shows after the next Update.

To add one, add its key to `FLAGS` in `src/flags/flags.ts` and read it in one place, the screen or component that shows the feature, with `useFlag`.
Once a flag has been on for everyone, remove it from `FLAGS` with every check that reads it, as the build plan's Stages were removed.

## State and effects

The app never calls React's `useState`, `useEffect`, `useLayoutEffect` or `useInsertionEffect`, and lint fails on any use of them, inline disables included.
What a person sees comes from the phone database, through its live queries, so there is one source of truth and every screen showing the same thing agrees.
A copy held in `useState`, kept up to date by an effect, drifts from the database as soon as anything else, such as an Update, writes to it.
Each need has its own tool instead:

| Need                                        | Use                                                         |
| ------------------------------------------- | ----------------------------------------------------------- |
| Data a screen shows when it opens           | The phone database, or `use()` on a promise in `<Suspense>` |
| Something a person does, such as a check-in | `useActionState`                                            |
| A source outside the app, such as a setting | `useSyncExternalStore`                                      |
| Setting up a native view                    | A ref callback that returns its cleanup                     |
| A value worked out from others              | Computed in render                                          |

The signed-in layout opens the phone database with `use()`, so no screen draws before its tables are ready.
The promise is kept outside the component, in `src/db/database.ts`, because `use()` needs the same one on every render.

The React Compiler is on, through `experiments.reactCompiler` in `app.config.ts`, and memoizes components and hooks as it builds them.
A derived value or a function passed down needs no `useMemo` or `useCallback`.
A component the compiler cannot prove follows the rules of React is left as written, so the app still runs, only without that memoization.

## Tabs

A signed-in Athlete moves around the app with the tab bar from design direction A: Home, Plan, Coach and Analytics.
Every tab shows for every Athlete.
They once turned on one build-plan Stage at a time, and that switch is gone now that all of them are on; a feature that is not ready for everyone waits behind a feature flag instead.

The tabs are Expo Router's JavaScript tabs, in `src/app/(app)/(tabs)`, drawing the `TabBar` from `src/ui` in place of their own.
Native tabs draw the system's own bar, Liquid Glass on iOS 26, with only its icons, labels and tint open to change, so they could not match the design's bar in the Quiet tokens and Inter.
A screen that opens over the tabs, such as a detail screen, goes beside `(tabs)` in `src/app/(app)`, where the signed-in stack shows it above the tab bar.

Every tab has the same bar at the top, from `src/tabs/tab-top.tsx`, so the Athlete finds the same things in the same place wherever they are.
The TrainWise mark, `Mark` in `src/ui/mark.tsx`, sits on the left; the bell, which opens [Waiting for you](#waiting-for-you) with a badge counting what waits, and the avatar, which opens [the account menu](#the-account-menu), sit on the right.
The tab's large title sits under the bar and scrolls under it, and its small title fades into the bar as it goes.

The mark also says whether the phone is updating, so the bar needs no spinner and no "Updated at" line while all is well:

- **While an Update runs**, its four bars pulse in turn, from `useUpdating` in `src/update/running.ts`.
- **As the Athlete pulls a tab down**, its bars light up one by one until the pull is far enough to update, in place of iOS's own pull-to-refresh spinner, which the tab hides.
- **Once a pull to refresh works**, "Updated at 12:02" shows under the bar for a moment, from `pullToUpdate` in `src/update/background.ts`.
- **Under Reduce Motion** the mark stays still and the bar says "Updating…" in words instead.

Under its row the bar holds the status line, which shows only when the phone's data needs a word, as [Working offline](#working-offline) describes.

### Waiting for you

What waits for the Athlete's answer or attention is on one screen, `trainwise://waiting`, which the bell in every tab's bar opens, from `WaitingForYou` in `src/waiting/waiting.tsx`.
The bell's badge counts the same things the screen shows, from `useWaitingCount`, so the Athlete knows from any tab whether there is something to do.
It holds, in order:

1. **Proposals** and **Threshold Proposals** not yet answered, each as its card, and the reminder of an approved Threshold Proposal, as [Proposals](#proposals) and [A new Threshold](#a-new-threshold) describe.
2. **The question after an Activity**, the newest still waiting, as [The question after an Activity](#the-question-after-an-activity) describes.
3. **The newest Win**, as good news with its sheet.
4. **The Weekly Review's row**, while it is of last Week and not yet opened, as [Weekly Review](#weekly-review) describes.
5. **Rows** for each [Insight](#insights) that stands alone and each Activity of the last 14 days that matched nothing, each opening its own sheet or screen.

Each card answers in place, and a screen opened from one, a Proposal, a Threshold Proposal or the Weekly Review, links back to Waiting for you.
With nothing waiting it says "Nothing waits for you".
A pull down there updates the phone, as on a tab.
`maestro/subflows/open-waiting.yaml` taps the bell and pulls until the card a flow names shows, which is how the flows reach every card.

## Goal Events

An Athlete adds the events they train for, says how much each matters, and the time they would be happy with, as [`GLOSSARY.md`](../GLOSSARY.md) names Goal Events, Priority and Target.
Home is where they are reached, since the Plan tab's boards have no list of them: its Goal events section lists the next three still ahead, soonest first, each opening its [Forecast](#forecasts), and its link opens `goal-events`, the list, soonest first, where each row shows its range on the day first, with how sure, then its date, distance and Priority, and opens its Forecast too.
A row with no range says why: a Goal Event beyond what TrainWise forecasts says so in the Forecast screen's own words, so only a row more training could help says No range yet.
The list's Add a goal event opens `goal-event`, the form that adds one, and the Forecast's Change goal event opens it with `?id=` to change or remove it, one tap further, as the owner chose; removing it from there returns to whatever opened the Forecast, since the Forecast goes with it, keyed on the form's `opener` route parameter.

The form checks what TrainWise would refuse before it saves, in `src/goal-events/form.ts`: a name, a day that has not passed, a distance up to 2,000 km, times in hours and minutes with the stretch one faster than the one the Athlete would be happy with, and no more than 100 Goal Events.
A blank first time means simply finishing.
A distance takes a comma as a decimal mark only with one or two digits after it, so "1,200" is refused rather than read as 1.2 km.
A Goal Event also takes its course, for a run as for a ride: how hilly it is, chips for Flat, Rolling, Hilly and Mountainous, tapped again to take one back, and its exact total climbing, in whole metres up to 100,000, a comma allowed for thousands, which outweighs the type and narrows the Forecast; each may be left out.
A change still waiting from a build that predates the course keeps the stored one rather than clearing it, as TrainWise does.
Under each time the form reads it back in words, such as "45 h 00 min", and it warns, without refusing, when the first time is slower than 20 min per km running or 5 km/h cycling.
What each edit and save does is in `src/goal-events/form-state.ts`; a form saves once, so a second tap on Save adds nothing.
Each Goal Event is saved as a Command, `addGoalEvent`, `changeGoalEvent` or `removeGoalEvent`, so it shows in the list at once, with or without signal.
A change TrainWise still refuses, such as one held offline until its day passed, shows on the list as "A change was not saved", with TrainWise's reason, and the Goal Event goes back to how TrainWise has it.

`goal_events` and its confirmed copy hold them.
Every Update page brings all of the Athlete's Goal Events, and the phone replaces both tables with them, so a removed one drops out and a reinstalled phone has them back after its first Update.
Changes still waiting in the outbox are replayed on top, as for any change, and a page from an older API without Goal Events leaves them alone.
The day is a calendar date with no time, kept as `YYYY-MM-DD`, so it reads the same in any time zone.
The form's date picker is `@react-native-community/datetimepicker`, a native module, so a build from before it needs `pnpm ios` again.

## Forecasts

For each Goal Event still ahead, the Athlete sees how it will likely go today and on its day, always as a range with how sure TrainWise is, never one time as if it were certain, as [`GLOSSARY.md`](../GLOSSARY.md) names a Forecast; the engine works it out as its [README](../backend/domain/engine/README.md#forecasting-a-goal-event) describes.
The Forecast screen, `src/app/(app)/forecast.tsx`, is option A of the [Forecast canvas](https://claude.ai/artifact/NkTczS4hbCrm8Riokakzrh), which replaced the A-Readiness board, since Readiness means today only.
It is opened from the Goal Events list, Home's Goal events and its race-day Workout, a Workout's [Goal Event line](#a-workouts-goal-event) when the range slipped, Analytics' Forecasts and Race week; opened by a link with nothing behind it, its way back is Home.

- **The range on the day** is the biggest thing on the screen, with how sure in a word and three bars, then Today and On the day on one time axis, faster to the left, with each Target marked across both, `ForecastRange` in `src/ui`, which VoiceOver reads as every range and Target in words.
- **The words** come from `src/forecast/describe.ts`: "likely between", "most likely about", never "you will", and each reason from its code, skipping a code or outlook this build has no words for; a confidence word it does not know counts as "Not sure yet".
  Every time in one Forecast is written one way, `clockFor`: hours and minutes such as "1 h 46" from 90 minutes, minutes under it, and minutes and seconds under 30 minutes or when the ends would otherwise meet; the fast end rounds down and the slow end up, so a range never reads as one time.
  The screen ends by saying a forecast is never a promise.
- **Then** the Targets in words, what would help most, what holds it back, what it rests on, and how the range on the day moved, a band chart with a table behind a tap.
- **No range.** With nothing to go on the engine sends none, and the screen says so rather than guess; a Goal Event added on the phone says no forecast yet until a later Update brings one; a passed one says it has passed.
- **Offline** it shows the last Forecast it had, and when that was worked out two or more days before, it says which day and names the Today row by it; a day behind is taken as the server's time zone.
- **After a change** to the Goal Event, while the change is in the outbox, the screen and every row say the Forecast is being worked out again, since the one on the phone is for the Goal Event as it was.

Every Update's last page carries every Forecast, `forecasts`, and the phone replaces `forecasts` with them, so a removed or passed Goal Event's Forecast goes; a page without the field leaves them alone.

`maestro/forecast.yaml` walks it signed in as `rising`, and `maestro/goal-events.yaml` opens a new Goal Event's, which has none yet.
`maestro/course.yaml` adds a ride with its course and changes it.
A Forecast says what it rests on, its course, as its type's band or its exact climbing, for a ride the Athlete's weight, and the races it counted; a ride with no course asks for one, and a course given only as its type asks for its exact climbing, under what would help most.

## Insights

An Insight is something TrainWise noticed that the Athlete should know before they ask, as [`GLOSSARY.md`](../GLOSSARY.md) names it; the server raises each one as the [coaching README](../backend/domain/contexts/coaching/README.md) describes.
They show as part of what waits for the Athlete, in [Waiting for you](#waiting-for-you), from option B of the [Insights canvas](https://claude.ai/artifact/Pk9YtF16qJj5sEyNQu7VPt).

- **Riding on a Proposal.** One that suggests a Proposal or Threshold Proposal still waiting shows as a "TrainWise noticed" band at the top of that card.
- **Standing alone.** Every other one is a row of its own in Waiting for you, which the bell's badge counts.
- **The sheet**, `src/app/(app)/insight/[id].tsx`, says what was noticed, the numbers behind it and where it was noticed from, then one next step: opening what it suggests, or asking the Coach about it.
  Offline or while the Coach is paused, asking is held back with a line saying when it can answer.
  Once what it suggested is answered, it says so instead of linking to it; a suggestion of a kind this build cannot open shows without a link.
- **Dismiss**, at the end of the sheet, sends `dismissInsight`, which takes it off this phone at once and off every other phone at its next Update; it stays dismissed, also when it reopens.
- **The words** come from `src/insights/view.ts`, by reason code; one with a code or numbers this build has no words for is left out.
- **Notifications.** Each Insight notifies once, opening its sheet, unless the Insights switch in Coach Settings is off; one riding on a Proposal shares that Proposal's Notification, which says the Insight's title, and never notifies of its own.

Every Update's last page carries every open Insight, `insights`, and the phone replaces `insights` with them; a page without the field leaves them alone.

`maestro/insights.yaml` raises a new threshold power with three strong rides, opens the band on its card in Waiting for you and dismisses the Insight.
The gallery shows the states that flow does not reach: the rows of Waiting for you, and the sheet offline, while the Coach is paused and once what it suggested no longer waits.

## Weekly Review

Once a Week is judged, early on Monday, the Athlete gets one look back on it and one ahead at the Week just begun, the [Weekly Review](../GLOSSARY.md), so the habit that brings them back is weekly and needs no nagging.
It is the only place they see their Kept Weeks.
The server makes it, as [the `planning` context](../backend/domain/contexts/planning/README.md#weekly-review) describes, and every Update's last page carries it whole until the next Week is judged; the phone keeps it in `weekly_review`, one row, so it opens offline, with a line saying so.

`trainwise://weekly-review` draws direction A of the [design canvas](https://claude.ai/artifact/E5V1tTs6dTPopoQ2YMAFu9), the verdict first, with option B's list of days for this week, from `weeklyReviewView` in `src/weekly-review/view.ts`:

- **The verdict.** The Week's dates, a mark, a tick or a dash, and one sentence: kept, with the share of the Training Load done, or lighter than planned, said without blame and with "Nothing carries over, so there is nothing to make up", which holds because the Training Engine moves a missed session only to a later day of its own Week.
  Days of time off in the Week count as kept, from the Athlete's time off on the phone, so a Week inside one reads "Kept, with 3 days of time off" and gives the share of the other days.
- **Training Load** done of planned, with a bar and a line at 80%, where a Week is kept; a Week with nothing planned on the days that count has no bar.
- **The Phase,** how many of its Weeks judged so far were kept, this one included; left out outside every Phase.
  The server sends only the count, not which Weeks, so it is a sentence rather than the canvas's row of Weeks.
- **Each Goal Event's Forecast,** its range of today moved faster, held or slipped, each with its own arrow or dash; one without a range at both ends of the Week, or for a Goal Event the phone no longer holds, is left out.
- **The smaller Wins** of the Week, which notified no one, each a `WinRow` in the banner's good-news look, opening its sheet while the phone still holds it.
- **This week,** each day with its Workouts, Rest, or not in the plan, the hardest day tagged Hardest and each day a waiting Proposal changes tagged Changes, so neither rests on colour.
- **The change waiting.** Each Proposal the review names, with its first reason, and the screen's one filled button, Review the change, below the scrolling content, opening it on its own screen, whose answer comes back here; with none, "This week is as you accepted it. Nothing to approve."

[Waiting for you](#waiting-for-you) shows a row for it while it is of last Week until the Athlete first opens it, from that row, the Notification or a link alike, which the phone keeps as `opened_at` on the review's row; a new review shows the row again.
Opened from that row, its way back is Waiting for you; opened any other way, it is Home.
Monday's Notification opens it, as [Notifications](#notifications) describes, unless the Athlete turns its switch off in [the Coach's settings](#the-coachs-settings).
`maestro/weekly-review.yaml` judges last Week kept with `judgeTestWeek` from `trainwise://changes`, opens the review from Waiting for you, accepts the change waiting in it, and back in Waiting for you sees the row gone; the gallery shows a Week not kept, one inside time off, and offline.

## Your race

After an A or B Goal Event, the Athlete sees how the race went and what comes next, option A of the race recap canvas, "the result first"; the server recaps the race and offers recovery as the [engine README](../backend/domain/engine/README.md#recovering-from-a-race) describes.
The screen, `src/app/(app)/race/[id].tsx`, is opened from Home's card while the race-recap or next-goal-event Insight is current, and from the Goal Event's Forecast, which links to it once there is a result.

- **The result** leads: the Goal Event, its distance and day, the time to the second, and one sentence on how it went against the Forecast and the minimum Target; a slower race says so plainly and that one race does not undo the training.
- **The bar**, `RaceResultBar` in `src/ui`, puts the Forecast range on the day as a band, each Target as a tick and the result as a dot on one time axis, faster to the left; VoiceOver reads it as one sentence.
  One row under it names them as the image it shares does, the Forecast on the left and the Target and stretch Target on the right, and wraps at the larger text sizes rather than placing a name under each mark, where they collided.
- **What your Forecast takes from it** says only what the phone can tell: a race never counts for its own Goal Event's Forecast, so it names the next one in the same Sport, which counts the race alongside the training, and its range today once it does; a slower race adds that one race moves a Forecast by 5% at most.
- **Recovery** shows the recovery Proposal for the race, with "Review recovery" opening it on the Proposal screen, and shows it approved once accepted, until the next Update brings the plan with it and the answered Proposal leaves the phone; a declined one goes.
- **What is next.** Once recovery is over with no Goal Event ahead, a card asks what is next, with "Add a Goal Event" opening the Goal Event form and "Not yet" dismissing the Insight on every phone.
- **Sharing.** The share button makes an image of the result, story-shaped at 1080 by 1920 pixels in the phone's theme, with `react-native-view-shot`, and opens the share sheet with `expo-sharing`.
  It is drawn from `ShareCardFields` in `src/race-recap/share.ts` alone: the date, name, distance, time, the Forecast range and minimum Target in words, and where each sits on the bar, never a health value, Wellness, Training Load or weekly volume.
  `react-native-view-shot` is past the version Expo SDK 58 pins, which `expo.install.exclude` records, since that one's types do not check.

The words come from `src/race-recap/recap.ts`, and the two Insights stay out of the Coach tab's lists and Notifications, which have no words for them.
Every Update's last page carries each race of the last six weeks, `races`, its result and the Forecast it was raced against, from the recap the server kept, so the screen still opens once the recap Insight passes; the phone replaces `races` with them, and a page without the field leaves them alone.

`maestro/race-recap.yaml` races a Goal Event today with the local API's `raceTestGoalEvent` Command, opens the recap from Home, accepts the recovery, then looks a month ahead with the local-only `Test-Days-Ahead` header and adds the next Goal Event from the question.
The gallery shows a race inside its Forecast and one slower, each with the image it shares.

## The Season Plan

The Plan tab shows the Athlete's whole season at a glance and this week day by day, from boards PlanSeason and PlanWeek on the design canvas, and is where they approve a Draft.

An Update brings the current Season Plan and the newest Draft, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes, and the phone keeps both in `season_plan_versions`, with its confirmed copy, so the plan opens with no signal.
A Version never changes, so each Update sends back the IDs of the confirmed copy, from `heldSeasonPlansOf`, and the API leaves the plans out while they match.

- **Season** lists each Phase with its dates, what it is for, its run and ride share of the Training Load, in words as well as a bar, and its lightest and heaviest week, with "You are here" on today's.
  Time off and Goal Events sit among the Phases on the days they fall, and Milestones list the days ahead when the long run and the long ride first reach their longest, and when each taper starts.
  `seasonEntries` and `milestones` in `src/plan/season.ts` work them out.
  Each Phase shows a small bar for each of its weeks and opens `trainwise://phase/<index>`, its own screen, from option A on the design canvas: what it is for, its hours each week as run and ride bars, how far the long run and long ride grow, and each week with what it holds.
  A week that is over says what the Athlete trained in it, this week how many of its Workouts are done, and a week ahead its long sessions, or that it is easier or holds a Goal Event, from `phaseDetail` in `src/plan/phase-detail.ts`.
  A week opens `/week/<monday>`, its own screen over the Phase, showing it as the Week view does, from `PlanWeek` in `src/plan/plan-week.tsx`, with a link back to the Phase; this week on Home opens it too, with a link back to Home.
- **Week** opens on the week today is in, steps a week at a time with Back to this week, and shows the week's planned time and Training Load, each Sport's share of the load, and every day's Workouts, named in words with their Sport, sets and Zone, from `src/plan/week.ts`.
  A strength Workout lists its Exercises under it, one a line, such as "Back squat · 3 × 6 · 2 reps in reserve · rest 3 min", from `exerciseLines` in `src/plan/workout.ts`; one drafted before Exercises were structured shows only its time.
  A narrow line wraps between its parts, each keeping the dot after it, so no line starts with a dot or holds one alone, and the Sport's dot stays beside the Workout's title however tall its lines grow.
  A Version keeps each distinct list of Exercises once, in `exercise_lists`, and `weeksOf` gives each strength Workout its own.
  A phone that held Versions before it could keep Exercises forgets them as it upgrades, in the `exercise-lists` migration, since a Version never changes and the next Update would otherwise never send them again.
  The `step-targets` migration does the same for the steps and bands a Workout's screen shows, kept in `steps` and `targets`.
  The `step-bands` migration clears the reasons of the Versions a phone already holds, as `week-reasons` does below, so the next Update sends them again with each step's own bands, which a kept day or a Workout a Proposal changed after a new Threshold needs.
  It counts the time already trained that week from the Athlete's Activities on the days the plan covers, the same days its planned time is on, from `trainedIn` in `src/plan/week.ts`, so a plan that starts on a Wednesday never sets Monday's ride against its own hours.
  An Activity the Athlete said was not training never counts; one they said was extra training counts, and shows on its day, so every minute of the time done is on the screen.
  A Week with no Workouts says Nothing planned rather than 0 min planned, and why in place of each Sport's share: the time off over its days, such as "Time off while you recover from your injury.", or its own reason, from `whyNothingPlanned` in `src/plan/workout-reasons.ts`.
  Under each Sport's share it says why the Week holds what it does, from the Week's own reasons and `weekReasonLines` in `src/plan/workout-reasons.ts`: a long run or ride left out because the Week's time for it came out shorter than TrainWise plans a long one, with both times.
  The Week's time is "about" so many minutes, because the engine counts it before it fills and trims the Week, and the note says that time goes to easy runs or rides only when the Week holds one; under 30 minutes the engine plans none.
  The API sends a Week only the reasons in `WEEK_REASONS_FOR_PHONE` in `@repo/contracts`, which the phone must have words for or fail to type-check, and the `week-reasons` migration clears the reasons of the Versions a phone already holds, so it still opens them offline and the next Update sends them again with their Weeks' reasons.
  A day before the plan starts or after it ends says so rather than reading as rest, and once the season is over the tab says when it ended and offers to draft the next one, from `seasonPlace` in `src/plan/week.ts`.
  A Workout reads Done once an Activity matched to it, or named in the Athlete's answer, reaches the phone: each Activity keeps the `workoutId` its Match names, and each Workout of a Version carries that ID.
  It reads Missed once the server has marked it missed, from the `missed_workouts` table, and Done wins when both are true.
  A Missed Workout TrainWise answered without a Proposal says why under it, such as not made up because no easy session of its Sport is left in the week to swap it into, from the `skipped` reason the Update carries with it and `missedLines` in `src/plan/workout-reasons.ts`; Home's card and the Workout's own screen say the same.
  An Activity that matched nothing shows on its day with What was it?, and opens the Activity to answer; one answered as extra training stays on its day, and opens the Activity.
  For the current plan, On your watch leads to the watch screen, below.
- **A Draft** shows as a card above either view: what it changes from the current plan, from `whatChanged` in `src/plan/changes.ts`, See what changes, and Approve.
  See what changes opens `trainwise://draft`, the Draft's review: how many phases move, days change and hours a typical week ahead takes, the season now and in the Draft as two lanes over the same months, each Phase it moves, adds or drops with what it was, and what it gives up.
  A Phase opens `trainwise://draft/phase/<index>`, its weeks against what the current plan has on the same days, even in another Phase, with the current plan's hours as an outline behind each bar, and a week opens `trainwise://draft/week/<monday>`, each day as the Draft has it and what it was.
  `draftReview`, `comparePhase` and `compareWeek` in `src/plan/draft-compare.ts` work them out, and every screen of the review keeps Approve the draft below its content.
  Approving saves `approveSeasonPlan`, whose apply in `src/plan/rows.ts` follows the planning context's rule, so only the newest Draft made from the current plan becomes current, at once and with no signal, with the plan-approved haptic; if TrainWise refuses it, the rebuild puts the plan back and `ChangesNotice` says why.
  Like TrainWise, it keeps today and every begun day as the current plan has them, each step with the bands it was planned with, and a later day within a week whose Workout an Activity already carried out, from `approving` in `src/plan/kept-days.ts`, so in the usual case nothing on Home or the Week moves when the Update brings the Version TrainWise approved.
  The Draft card's changes and its review show the Draft the same way, so they list only what approving changes.
  Something can still move in four cases.
  Today is read when the approval is applied, and nothing applies it again at midnight, so an approval still unsent past midnight keeps the day before until the next Update.
  TrainWise reads today in the time zone the phone last sent, so a phone that has since crossed time zones may keep a different day.
  An Activity TrainWise has matched but the phone has not yet received counts on TrainWise only.
  And the phone holds only the current Version, so a day an older Version decided before the current one began is left to the Draft, which happens only when a Draft starts before the plan it was made from.
  It then runs an Update, which sends the approval and brings back when it was approved; until then the status says whether TrainWise has it yet, from `readSentApprovals`.
  A Proposal accepted on the phone before it makes a new Version first, so TrainWise refuses a Draft made before it, and the apply leaves such a Draft waiting.
  While that Proposal's approval is unsent, the card and the review say the draft waits until it reaches TrainWise, since TrainWise still accepts the Draft if it refuses the Proposal; once TrainWise has it, they say the draft can no longer be accepted, from `draftCannotAccept` and `readAcceptedProposal`, until the Update brings the plan with the change and any Draft drafted again on top of it.
  The first Draft has nothing to compare with, so its card asks the Athlete to look through it and approve it.
  Under that, What it gives up lists the Draft's trade-offs, such as a Sport brought back for a Goal Event or strength left out without a gym, each put into words by `tradeOffLines` in `src/plan/trade-offs.ts` with the Goal Event or time off it names; one this build has no words for is left out.

With no plan, the tab offers Draft my plan, which saves `draftSeasonPlan` and runs an Update to bring the Draft back, or, with no Availability yet, the way to set it.
The button ignores a second tap until that Update is done, so a Draft is never asked for twice.
While a Draft asked for has not arrived, `isDrafting` says so and the tab shows Drafting your season plan.
`maestro/plan.yaml` walks it: drafting a first plan, approving it, the season, a Phase and one of its weeks, and stepping through the weeks.
`maestro/plan-draft-review.yaml` adds time off to an approved plan, which makes a new Draft, and reviews it down to a week's days before approving it.

### Proposals

The phone also keeps the Proposals waiting for the Athlete, changes to part of the plan that TrainWise offers, in `proposals`, from each Update, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
Each one shows as a card in [Waiting for you](#waiting-for-you) and above the Season and Week on the Plan tab, from board A-Proposal on the design canvas: why in one sentence, its first two changes as Was and Now, each Week it touches with its planned Training Load and time before and after, and Approve and Decline.
See every change and why opens `trainwise://proposal/<id>`, which lists every change under the Week it lands in, Before and After, with why each Workout after is planned so, and keeps Approve and Decline below the scrolling content, in reach of the thumb.
`proposalView` in `src/plan/proposal-view.ts` works it out against the current plan on the phone, so both open offline.
Each change is a day as it was and as it will be: a Workout moved to another day shows under the day it lands on, with what that day held before, such as the other half of a swap, or nothing; on a day that keeps another Workout untouched, before shows the moved Workout as it was.

- **Why.** `proposalReasonLines` words the Proposal's own reasons, says each sentence once, and leaves out a code it has no words for, as `tradeOffLines` does: the Workout Option the Athlete chose, the Missed Workout it answers and how, the pain they reported, in their own closed choices and never as a diagnosis, or for an easier day, what their Readiness said, which parts were off their usual range, and plainly what becomes of today's hard or long Workout.
  The card leads with the first of them, and for a code this build has no words for, with the first changed Workout's own reason, from `workoutReasonLines`, which words why each Workout was moved, swapped, shortened, eased, rescheduled or trimmed to make room, and says a swap, shortening or easing TrainWise offered for Readiness, from its own `-for-readiness` codes, in Readiness's own words, go easier or easy only, rather than as the Athlete's own choice.
  When pain stops training, the advice to see a doctor or physiotherapist shows on the card as well as on the screen, marked so it never reads as one more reason.
  A Goal Event kept inside a pain Restriction asks, under its change, whether the Athlete still wants to race; there is no button to answer it yet.
- **Building back.** A Proposal that takes load away also shortens Workouts in the Weeks after it, so the plan never ramps faster than the load limit; each of those carries the Workout reason `builds-back`, so it shows under its own Week with why it is shorter.
- **Answering.** `approveProposal` and `declineProposal` mark one answered at once, with no signal, through their applies in `src/plan/proposals.ts`, which follow the planning context's rule: only a Proposal drafted against the current plan can be approved, so the card offers Approve only for one.
  For any other, the card and the screen say why in `cannotAccept`'s words, and never claim more than TrainWise will do.
  While a Draft accepted on the phone has not reached TrainWise, a Proposal drafted against the plan before it is not refused yet: TrainWise refuses it once it approves the Draft, and still accepts it if it refuses the Draft, so the card says the change waits until the new plan reaches TrainWise rather than that it can no longer be accepted.
  Until then it reads against the plan TrainWise holds, from `readHeldPlan`, so its changes still show; the plan on the phone may no longer have the Workouts it changes.
  The same holds after another Proposal accepted on the phone, whose Version replaces the plan this one was drafted against: the apply leaves it waiting, and the card says it waits until the other reaches TrainWise, then that it can no longer be accepted, from `readAcceptedProposal`.
  Approving plays the plan-approved haptic; declining asks nothing more.
  The card turns into Approved or Declined in place, and the Update after it, which sends the answer and brings the Version approving made, takes the card away and puts the new Workouts on the Week.
- **Refused.** A refusal, such as an approval made offline after the plan moved on, plays the warning haptic, puts the Proposal back as waiting, and `ChangesNotice` says why; a Proposal TrainWise drafts again for the plan as it is arrives as a new card under it.

`readProposals` reads them all, answered ones included, and `readWaitingProposals` the ones not yet answered.
Only TrainWise drafts a Proposal, so a development build's `trainwise://changes` asks the local API for one with `draftTestProposal`, and `maestro/proposal.yaml` reads one, declines it, and approves the next.
A Proposal that changes a strength Workout's exercises lists them before and after, on the card by name and on its screen in full, and `maestro/exercise-change.yaml` approves one.

### Changing a Workout

An Athlete can move, swap, shorten or ease a Workout of the current plan from today to the end of next week, from Change this workout on its screen.
The Week and Home show only what each Workout is, so its details and the way to change it are one tap away, on its screen.
Each Workout Option is checked on the server, and the Update's last page carries them all, which the phone keeps whole in `workout_options` with when they were checked, so the screen opens offline.
A Workout offers Change only while the last Update brought its options, its day has not passed and nothing has been done for it, nor, for one of today, for any Workout of today, as TrainWise refuses those; `canChange` in `src/plan/workout-options.ts` decides.
A second tap on an option, before the Proposal screen opens, does nothing, so one choice drafts one Proposal.
`trainwise://change-workout/<id>` lists the options offered under Move it, Swap it, Shorten it and Make it easier, each with what it does to the Week's planned Training Load and time, then Not offered, saying in words which rule each other one would break, from `optionsView`.
With no signal it says when the options were checked.
Choosing one saves `chooseWorkoutOption`, which changes nothing on the phone, since only the Training Engine drafts, and opens the Proposal screen, which shows the Proposal once the Update that sends the choice brings it back; the server checks the choice again against the plan as it is then.
The weeks it builds back show on the Proposal screen, not here.
`maestro/change-workout.yaml` opens the options from today's Workout and from the Week, and chooses one.

### What if

An Athlete can ask what a change would do to their season before making it, from Explore a what-if beside the status line of the Plan tab's Season view, which only an approved plan shows.
`trainwise://what-if` lists the five what-ifs the server explores, from `WHAT_IFS` in `src/what-if/change.ts`: more or fewer hours of running or riding, missing a week, another Priority for a Goal Event, another strength session, and less volume.
Each opens its own sheet, `what-if/ask`, with a control for it: a Sport and hours stepper that stops before under an hour a week is left, a stepper over the Weeks still to come that leaves out Weeks already wholly time off, a Goal Event and its other Priorities, a share of usual from 50% to 95%, or, for strength, only words.
See what changes asks `POST /v1/scenarios` and opens `what-if/answer` in the sheet's place, which leads with the answer: each Goal Event in date order, one line for one the what-if leaves alone, and for the rest how far the likely result moves, both Forecast ranges on one axis, the Targets and Form on the race morning.
Then the Weeks it changes, the first shown and the rest a tap away, and what it gives up, in `tradeOffLines`'s words.
`answerView` and `refusalOf` in `src/what-if/answer.ts` word every refusal, every rule a plan could break and every reason a what-if cannot be a Proposal.
A Scenario changes nothing, so it is never kept on the phone's database: `src/what-if/explore.ts` keeps the last few answers in memory by a key the sheet makes, and with no signal the answer says exploring needs a connection, with Try again.
Make this a Proposal saves `proposeScenario` with a new UUIDv7, sends it at once, and opens the Proposal screen in the answer's place, as Changing a Workout does; its Why names the what-if asked.
A what-if too large for one Proposal, or one past the Athlete's settings, says so in place of the button; for hours it offers Change when I can train, which opens Availability with the extra hours filled in, and for a Priority the Goal Event's screen.
When TrainWise refuses `proposeScenario`, because the plan moved since the what-if or it became too large, the Proposal screen says so and offers to look at it again.
`maestro/what-if.yaml` opens the list and two sheets, explores missing a week, makes it a Proposal and declines it.

### Planned versus done

An Activity's screen shows how it went against its Workout once the server has matched them, from board ActivityDetail on the design canvas.
The Workout's name becomes the title, a headline says whether it was done as planned, Time and Load say what was planned, and Step by step puts each planned step beside what was done in it.
Once an Activity's screen is open, a pull fetches an Update, since the Match arrives with a later Update than the Activity itself.
The headline says harder or lighter than planned when the server judged the load off target, by more than a tenth either way, and a planned step nothing was done in shows as Not done, so the table and the headline's count agree.
Each step is measured the way its Sport is coached, pace first for running and power first for cycling, and says on target, or which way it was off, in words as well as colour, from `stepRows` in `src/activities/compare.ts`.

An Activity that matched nothing asks once what it was, from board ActivityUnmatched: in place of a Workout, extra training, or a commute or not training.
In place of is offered only when there is a Workout to name, the nearest one of the same Sport in the week up to the Activity's day that no other Activity counts as, from `replaceableWorkout` in `src/activities/unmatched.ts`.
A later Workout is never offered, since answering would mark it done before its day.
The answer saves `explainActivity`, whose apply in `src/activities/answer.ts` shows it at once and with no signal, and can be changed later.

Every Activity's screen asks "How hard did it feel?", once and optionally, as five choices from 2, easy, to 10, the hardest they could, on TrainWise's 1 to 10 of Perceived Effort.
A tap saves `rateEffort`, whose apply in `src/activities/effort.ts` shows it at once and with no signal, and confirms in place with a check and a light haptic; tapping the chosen one again takes it back.
The question after an Activity, below, leaves effort to this one, so an Activity has one effort however it was asked.

### The question after an Activity

When an Activity departed from its Workout in a way only the Athlete can explain, TrainWise asks one short question about it, as the [training context](../backend/domain/contexts/training/README.md#activity-questions) describes, from option B of the Activity Question design canvas with option A's Your view.
The Update brings it on the Activity as `question`, which the phone keeps in the `question` column of `activities`.

- **Asking.** A card names the measured gap in plain words, such as "It ended at 32 of 45 minutes. Why?", from `gapOf` in `src/activities/question.ts`, with the run's day and its last day to answer, and four answers: on purpose, too tired, it hurt, or felt harder than it should.
  There is no fifth, open answer, since what the Athlete says may be health data.
  One tap saves `answerActivityQuestion`, whose apply shows it at once and with no signal, with the saved-form tap and Saved for VoiceOver.
- **Where.** [Waiting for you](#waiting-for-you) shows the newest question still waiting, and folds it to what was said once answered there, with Change; the Activity shows it under its headline.
  A question waits until its last day, three days after the Activity, then is no longer shown unanswered.
- **It hurt.** "It hurt" opens Something hurts, below, tied to the Activity, so pain is asked the same way everywhere, and its Tell TrainWise sends the Pain Report inside the answer, which TrainWise passes on to the pain rule even once the question has closed.
- **Your view.** Once answered, the Activity shows the answer in a Your view box, apart from what the watch measured, with Change your answer while the question is open.
- **Closed.** An answer made with no signal that reached TrainWise after the question closed is refused; the Activity says so calmly, with OK, rather than Home listing it as a change not saved, since nothing else changes.
- **Notifications.** A question that arrives while the app is closed gets one quiet Notification, as [Notifications](#notifications) describes, named after the session, such as "Tuesday's Easy run", with the gap and "Why? Answer in one tap."
  Tapping it opens that Activity rather than Waiting for you, since Waiting for you shows only the newest question.
  Once the question is answered on any phone, or its last day has passed, the next Update takes the Notification away; one tapped before that finds the answer as Your view, or says calmly that the question has closed.

`maestro/activity-question.yaml` first moves the next run or ride to today with `planTestWorkoutToday` from `trainwise://changes`, so it passes on any day, then syncs a session cut short against it, answers in Waiting for you, changes it to "it hurt" through Something hurts, and changes it again on the session.
The `activity-questions` migration starts the Update over, so Activities already on the phone arrive again with their question.

Below the facts, which add a ride's best 20-minute power and the climb where there was one, a line says where the Activity came from, such as "From Garmin Forerunner 965 via Intervals.icu" or "From Hevy", from `activitySource` in `src/activities/detail.ts`.
The first Update after the `activity-measures` migration fetches every Activity again, since the ones already on the phone came without their climb, source, measures and effort.

### On your watch

The watch screen, from board WatchSync, lists today and the six days after, and where each Workout stands on its way to the Athlete's Garmin: on the watch, on the way, or not sent, each with words and a mark.
Strength and mobility stay in the app, as the watch cannot follow sets.
When a Workout did not send, a card says why and what happens next, with the way to connect Intervals.icu again when that is the cause, from `watchProblem` in `src/plan/watch.ts`.
Once Intervals.icu is disconnected or has stopped accepting TrainWise, the server writes no Delivery, so nothing reads on the way: each Workout not already on the watch reads not sent, the Week's On your watch row says the same, and the card asks to connect again even when everything was sent before.
A Goal Event no longer in the Athlete's list is left out, as the server never sends it.
It reads the `workout_deliveries` table, which each Update replaces whole, so it opens with no signal and says how things stood at the last update.

`maestro/planned-vs-done.yaml` walks both screens and the Week: it makes a watch sync through the fake Intervals.icu, so `pnpm --filter mobile e2e` passes it this checkout's API and fake Intervals.icu addresses, from `scripts/e2e.mjs`.

### A Workout

Each run, ride and strength Workout on the Week opens its own screen, `trainwise://workout/<id>?version=<id>`, from boards A-Workout, WorkoutRide and WorkoutStrength on the design canvas.
It names the Version it was opened from, since a Workout keeps its ID from one Version to the next and the Draft may plan it differently.
It reads the Season Plan on the phone, so it opens with no signal; a Workout the plan no longer holds says so.
`src/plan/workout-detail.ts` works out what it shows, and `src/plan/workout-view.tsx` draws it:

- **Missed**, under its time, once TrainWise marked a Workout of the current plan missed and no Activity has carried it out since, with how TrainWise answered it, as on the Week.
- **Steps** in the Athlete's own numbers, as the Training Engine set them from their Thresholds: pace on a run, with heart rate as the other way to judge it, and power on a ride.
  `stepsOf` reads them from the Version, which holds each distinct step and each distinct set of bands once, through `bandsOf`, so a day kept from an earlier Version shows the bands it was planned with, as [the contracts' README](../packages/contracts/README.md#updates) explains.
  Without a Threshold for the Sport a step reads as an effort out of 10 and how it feels, and the screen says why; an intensity the app does not know yet gives no effort at all.
  A set of intervals reads once, with its repeats and the easy part between each one.
  A ride set in watts also says how to ride it without a power meter.
  A Workout from an API older than steps shows its main set alone.
- **The intensity strip**, each step a bar as long as it lasts and as tall as it is hard, the work in the Sport's colour; VoiceOver reads it as words.
- **Why this workout**, in three parts under their own questions: What it trains, Why on its day, such as Why Wednesday, and Why this hard and this long, from option A, One section, three questions, of the Why this workout design canvas.
  The answers are the reasons the Training Engine recorded for the Workout, in each Version's `reasons`, which `workoutReasonLines` in `src/plan/workout-reasons.ts` puts into words, naming the Workout's own Sport, as `tradeOffLines` does for a Draft; one this build has no words for is left out, and so is a question with no reasons, such as strength's effort.
  What it trains opens with what its Workout Template is for, from the basis in the [Training Engine's README](../backend/domain/engine/README.md#workout-templates), since the recorded reasons never say it.
  `whyThisWorkout` in `src/plan/workout-detail.ts` puts the parts together; a Workout with no reasons, drafted before the engine recorded them or in a Version whose reasons have not arrived, says what its template is for and where it sits in its Phase and Week instead, without the questions.
  A phone upgraded to the build that holds them keeps the Versions it held, so the plan still opens offline, but no longer names them to the API until they have their reasons, so the next Update sends them again and fills them in.
  The Week's Workouts open this screen, so the reasons for any Workout in the Week are a tap away.
- **Its Goal Event**, the last line of Why this workout, as described under [A Workout's Goal Event](#a-workouts-goal-event).
- **Whether it is on the watch**, from `watchLine`, which asks `watchStatusOf` in `src/plan/watch.ts`, as the watch screen does, so the two always agree: on the watch, on the way, not sent and why, or in the app for strength.
  A Workout done or past says nothing, one beyond the coming week says it goes in the week before it, and a Draft never goes to the watch.
- **A strength Workout** lists its exercises instead of steps, from its Version's `exerciseLists`: each one's sets and reps or seconds, the weight or the reps to leave in reserve, and the rest, from `exerciseRows`, which a Proposal's exercise lines use too.
  One drafted before TrainWise listed exercises says the next plan lists them.

`maestro/workout.yaml` walks it: opening a Workout from the Week, reading it and going back.

### A Workout's Goal Event

So each Workout visibly leads somewhere, its reason ends with the Goal Event it is for and what the current Phase has done to that Goal Event's range today, on Home's card and on the Workout's own screen, from option A, One closing line, of the Goal Event line design canvas.
It reads like "For City Half Marathon. This Build Phase moved your range today faster, to 1 h 41 to 1 h 45.", or that it held, or plainly that it slipped, and a slipped range adds See why, which opens the Goal Event's [Forecast](#forecasts); the whole line is the link, so it is easy to tap.
An arrow up, a flat line or an arrow down goes before it, in the positive colour, muted or the caution colour, so the change never rests on colour alone; VoiceOver skips the mark and reads the line with each time in words.

`goalEventLine` in `src/forecast/goal-event-line.ts` decides it from each Forecast's `phase`, which the phone keeps with it, as the [planning context](../backend/domain/contexts/planning/README.md#forecasts) works it out.
The Goal Event is the one the Workout's `purpose` reason names, else the Anchor of the current Phase.
There is no line with no Goal Event ahead, no range today at both ends of the Phase, a Forecast being worked out again after a change, a Workout outside the current Phase, which the Forecast says nothing of, or a Draft's Workout.
`maestro/goal-event-line.yaml` opens today's Workout and finds the line on both.

## Home

Home is what an Athlete sees first: today's Workout and why it is planned, once there is a Season Plan, from boards Main and A-HomeLarge on the design canvas, and the training they have done, from board A-HomePhase1.
Above the title it shows the date, and under it the notices about changes not saved, a lost Intervals.icu connection and the Import, then, in order:

1. **Race week**: in the Race Week of an A or B Goal Event, the card that leads to it, as [Race week](#race-week) describes.
2. **Readiness**, today's, as [Readiness](#readiness) describes.
3. **Today**, from the current Season Plan, as described below.
4. **Last activity**: the newest Activity's distance, time and Training Load, whether it was the hardest day of the week, and the way into it.
5. **This week**: the time trained since Monday, split by Sport; with a plan, it moves up under Today, says how much of the Week's planned time is done, counting what the Week view counts, and marks each day done, missed, planned or rest.
   A Week with nothing planned says the time done, such as "3 h 00 done", never against a planned 0 min, and why nothing is planned where the Week says.
6. **Fitness and fatigue**: today's Fitness, Fatigue and Form, and what Form means in words.
7. **Goal events**: the next three still ahead, soonest first, with how far off each is, from `upcomingGoalEvents` in `src/home/goal-events.ts`, and the way to all of them.
8. **Recent activities**: every Activity, newest first, each opening its own screen.

What waits for an answer, Proposals, the question after an Activity, Wins and the Weekly Review, is not on Home but in [Waiting for you](#waiting-for-you), behind the bell in the bar.

### Today

`todayOf` in `src/home/today.ts` finds today's Workouts in the current Season Plan, by the phone's own calendar day, from the same `daysOf` the Week uses, so Home and the Plan tab never disagree.
Each Workout is a card with its Sport, time and Zone in words, its name, and Done or Missed with a mark, as on the Week; a run or ride shows its intensity strip, and a strength Workout lists its Exercises.
Under it is whether it is on the watch, from `watchLine`, why it is planned, from `whyInBrief`: the What it trains part of `whyThisWorkout`, or, for a plan from before the reasons, all of it, so where the Workout sits in its Phase is not lost, its [Goal Event](#a-workouts-goal-event), and Open workout, which opens the Workout's own screen with a link back to Home.
A double day shows both, each saying which of the two it is.
On a Goal Event's day the card is the Goal Event, by name and Priority, and opens it.
Once an Activity has carried the Workout out, See how it went opens it, with planned against done.
A day with nothing planned is a rest day, and names the next Workout; a day of time off says so with the kind of time off, and a day before the plan starts or after it ends says so instead.

Before there is a current plan, the slot says what stands in the way, from `homePlanOf`: a first Draft waiting for approval, a Draft being drafted, or no plan yet, each leading to the Plan tab.
While a newer Draft waits beside the current plan, a line under today's Workout leads there too.
With no plan on the phone, it has the four states of `screenState` below.
`weekGlance` marks the days of This week: a day reads done once every Workout on it is, and missed once any is.
Each mark has its own shape, a tick, a cross, a ring or a dash, and VoiceOver reads the seven days as one line, so none relies on colour.
`maestro/home.yaml` walks Home in whichever state the Athlete is in, and `maestro/plan.yaml` ends on Home with the plan it approved.

While the Import of the Athlete's history runs, Home also shows its arriving state, from board FR-C5-Home: how many Activities have come in, and a bar for each year on the phone.
The Import brings the newest Activities first, so every year after the oldest one is complete, and the oldest is still arriving.
Intervals.icu gives no total, so there is a count and no share; `describeArrival` in `src/home/arriving.ts` works it out from `import_progress` and the Activities.

Each screen that reads Activities has the same four states before it has any, from `screenState` in `src/update/screen-state.ts`: loading while the first Update runs, no signal, an error with Try again, or empty once an Update arrived with nothing in it.
Once the phone holds Activities, the screen shows them, whatever the signal.

### Reporting pain

When something hurts, the Athlete says so in a few taps, and TrainWise eases the coming days rather than letting them train through it, as section 7 of [`PRODUCT.md`](../PRODUCT.md) asks under Medical boundaries.
Something hurts sits under Today on Home, and at the end of today's and later Workouts of the current plan; both open `trainwise://pain`, a sheet, from option A of the Report pain design canvas.
Answering "it hurt" to [the question after an Activity](#the-question-after-an-activity) opens it too, saying which Activity, and then sends the report as that answer.

- **Asking.** Where it hurts, how much and whether it changes how they move, each a closed choice with nothing chosen for them, then Tell TrainWise; a missing answer says so beside its question.
  It asks where, never what it is, and saves `reportPain` as any change is saved, playing the saved-form tap, never the warning one, since reporting pain is not a refusal.
- **What to do, at once.** The same sheet then says what to do, in fixed words that name no condition, from `painAdvice` in `src/pain/advice.ts`, so it shows with no signal.
  Severe pain, pain that changes how they move and pain in the chest lead with Stop training, and see a professional; chest pain also says to call the local emergency number if it came on suddenly or with short breath, dizziness or faintness.
  The rest say how long to rest from running or keep it easy, what to do today, since a Proposal for pain never changes today, and to see a doctor or physiotherapist if it still hurts in a week or gets worse.
  The days and Restrictions come from `painEasings` in [`@repo/contracts`](../packages/contracts/README.md), a copy of the Training Engine's rule that the engine's spec checks against its own, run over every Pain Report on the phone, so new pain keeps to the stricter rule of any earlier pain still running, and pain reported for a week stops training, as the plan will.
  The phone holds the last four weeks of them in `pain_reports`, which Updates fill and `reportPain` adds to until one confirms it, as any change is replayed.
- **The coming days.** Under the advice, `comingDaysOf` in `src/pain/report.ts` follows the Proposal that eases them, which names the report in its `pain-eased` reason: waiting, under `Waiting`, then See the change, which opens it with the screen the sheet was opened over, Home or the Workout, as its way back.
  With no signal it says the report is saved and goes once back online, and when an Update fails it says TrainWise tries again later.
  Once an Update brings no Proposal for it, it says none came and to keep to the advice whatever the plan shows, never that nothing needs to change, since the phone cannot tell nothing to ease from a plan that could not be changed; with no plan, it says the next plan keeps to it.

`maestro/pain.yaml` reports pain from Home and reads the answer.

#### A pain report the Coach drafted

The Coach never reports pain on its own word: it drafts a Pain Report in the Conversation, and the Athlete confirms it with a tap, from option A of the [Coach pain report canvas](https://claude.ai/artifact/1EYJtx5m69Lg1HW4mw9Lzr).
The draft arrives with the stream's `pain` event and with the settled turn's `painDrafts`, kept in `coach_turns`.

- **Report it** sends `reportPain` with the draft's own ID, as Something hurts does, so it saves with no signal, and a second tap or a second phone keeps one report.
  The card then shows the same advice as the sheet, from `painAdvice`, and under it the Proposal easing the coming days, as an Update brings it.
  The turn's `pain_answers` keeps the answers this phone sent, so when another phone's report of the same draft was kept first, the card says what was kept and to tap Something hurts if it is worse now.
- **Change answers** opens Something hurts with the draft's answers chosen, which sends it with the same ID.
- **Not now** is kept on this phone only, in the turn's `pain_answers`, and is never a Command, so the Coach is not told; Report it after all undoes it that day.
- **A stale draft.** A draft can be sent only on the day it was drafted, since a report says how it hurts now; from the next day it offers Something hurts instead.
- **Stop advice stays.** When a declined or stale draft's answers would rule training out, such as severe pain or pain in the chest, the card keeps that advice in sight, with the emergency line for the chest, though nothing is reported and the plan is unchanged.
- **A newer draft.** When the Coach drafts again in the Conversation that day, the older unreported draft stands aside and cannot be reported, so one pain is reported once.
- **Earlier days.** A draft reported on an earlier day shows one line saying when and what was kept, and no advice, since its Today no longer applies.

`painDraftView` in `src/coach/pain-draft.ts` decides which of these a card shows.

`maestro/coach-pain.yaml` drafts, declines, reports and changes drafts through the fake Claude.

### Race week

In the [Race Week](../GLOSSARY.md) of an A or B Goal Event, from 7 days before it to the day itself, Home shows a card right under its title that leads to the Race week screen, `src/app/(app)/race-week.tsx`, from option A of the [Race Week canvas](https://claude.ai/artifact/2o5QX7g3aL1fVBwxDf5ZEp), which replaced the older RaceWeek board.
It holds, in race order, the Pacing Plan, the Taper's Workouts left, each opening its own screen, and the Fuelling Checklist; on the day itself the Taper is done, so the pacing and the race morning's steps lead.
It reads only the phone, so it opens with no signal.

- **The days to go** are counted on the phone from the Goal Event's date, by `daysToGo` in `src/race-week/race-week.ts`, not taken from the Update, and a Race Week whose day has passed is hidden before the next Update drops it, as is one whose Goal Event the phone no longer holds on that day, removed or moved offline, and one under time off on the phone, such as an injury added offline, since the engine shows none then.
- **The Pacing Plan** shows one Target at a time, minimum or stretch, chosen in the route's `target` so it needs no state; `describePacing` in `src/race-week/pacing.ts` words a run's steady pace, finish and splits, a ride's most effort each hour, and the Zone each sits in with the kind of Zone it counts in.
  The splits are rows VoiceOver reads one at a time, in order.
- **Pain on the day** asks whether the Athlete still races before any pacing shows, and then shows the minimum Target only.
  The pain that asks is the Update's or one reported on the phone since, whose Restriction `painEasings` says covers the day, the strictest and then the newest, by `raceConfirm`; so pain told with no signal asks at once.
  A report not yet sent is dated by the phone's own day, which can differ from the Athlete's time zone near midnight, so it covers a day more at each end.
  "Not racing this time" opens the Goal Event to change or remove it.
  The answer is kept on the phone in `race_answers`, by Goal Event and Pain Report with the Restriction it was given under, so a new report or a stricter Restriction asks again, and a Restriction word this build does not know counts as the strictest; it is not a Command.
- **The Fuelling Checklist** is worded by `fuellingChecklist` in `src/race-week/fuelling.ts`, which skips a step it has no words for, and says it is general guidance, not medical or dietary advice.
  Its ticks are kept in `fuelling_ticks` on the phone only, since they matter for one week and are not training data, and both ticks and answers are forgotten by the first Update after the Goal Event's day, not when a Race Week drops out for a while, such as for a moved Goal Event waiting for approval.
- **The Forecast** on the day sits in a card above the pacing, with how sure it is and the Targets in one line, opening the whole [Forecast](#forecasts); under pain it waits with the pacing until the Athlete says they still race, and then, like the whole Forecast while that pain lasts, leaves out the stretch Target, so nothing nudges them towards a faster time.
  The Taper's goal-event row opens the Forecast too.

`maestro/race-week.yaml` walks it signed in as `rising`, whose 10 km is always within the week, and reports severe knee pain first, so the question always shows.

## Readiness

Each morning the Athlete learns whether today is a day to push or to ease off, and why, as [`GLOSSARY.md`](../GLOSSARY.md) names Readiness: one of three words, ready, go easier or easy only, never a score, and nothing that looks like a medical reading or a grade.
The Training Engine judges it, as [its README](../backend/domain/engine/README.md#readiness) describes; the phone only words and draws what it said.
The design is direction A of the Readiness design canvas, the word and then the parts, with option C's Not counted today group on the screen; it replaces the HealthReadiness board.

An Update's last page brings today's Readiness and the Wellness of the 7 days up to it, and the phone replaces both, in `readiness` and `wellness_days`, never merging, so a day the API stops sending is gone.
Both are read only, so they have no confirmed copy, and every screen reads them from the phone, so they open with no signal and with no wait at cold start.
`describeReadiness` in `src/readiness/describe.ts` words it all:

- **The judgement** as its word, an icon of its own shape, what to do, and a sentence for each reason; one far-off part held for 3 days says so in one sentence.
  A held part also says to ease off and take time off if the Athlete feels unwell, and nothing ever names an illness.
  A ready day with one part off says that one sign alone does not change the day.
  What to do follows today in the plan, from `todayPlannedOf` in `src/home/today.ts`: on a day with nothing planned, such as a rest day, time off or a Week with no session, it says Nothing planned today and gives no advice on training, while the word, the reasons and the parts stay; with no plan covering today, a ready day says to train as the Athlete likes rather than as planned.
- **Each part**, sleep, resting heart rate, HRV and Form, with its value, its Usual Range and where it sits, in words with an arrow, and the source it came from.
  Where another source recorded the same morning far from it, such as a night more than an hour apart, it says what that source recorded, rather than settling it silently.
  Only the side that means less recovered counts against today, and only that side takes the caution colour; a long night, a high HRV or fresh Form never does.
- **What cannot be judged** says why instead of drawing an empty bar: a value from an earlier day, with its day, drawn as a ring and not counted; a part with too short a history, with how many more days its range needs; and a missing part, such as HRV from a watch that does not measure it.
- **Too little to judge**: with no sleep, resting heart rate or HRV at all, the card says what Readiness needs and leads to Intervals.icu, or on an iPhone where Apple Health is off, to [Apple Health](#apple-health); in the first weeks it says how many more days the soonest Usual Range needs.
- **An earlier day's Readiness**, such as yesterday's while the phone has no signal, is shown as that day's, in grey, never as today's.
- **With no judgement, nothing counts**: a part measured off, such as Form before the watch has synced the night, stands with the others under Measured this morning, never in the caution colour.
- **The Athlete's own Check-in answers** read as what they said, such as "You said your energy is lower than usual", never as a measurement, under What you said; feeling worse counts once, and only beside a part measured off, as `felt-worse` says.
- **Newer words** from a later engine never stop the screen: a part or question the phone does not know is skipped, a quality it has no words for is not counted, and an unknown reason on a day to ease off adds a line saying another sign counted too.

Home's card sits above Today and opens `trainwise://readiness`, which shows the judgement and every part in groups: counting against today, within or better than usual, what you said, and not counted today.
Both say when Readiness was worked out in the same words, such as "Worked out at 06:40 this morning", and the screen shows no plain "Updated at" line beside it while its data is from today, so one judgement never carries two times; when the phone is offline, still saving a change or has nothing new since an earlier day, the status line above it says so, `LastUpdatedLine`.
On Home a part that counts says so in a word as well as in colour, with no arrow, so every value in its grid starts at the same edge.
A Readiness dated after the phone's own day, as when the phone's clock is behind, shows as today's.
Each part draws the `RangeBar` from `src/ui`: the Usual Range as a band in the `band` token, its edges in `muted` so the band holds its contrast, and the value as a mark, with the value, the range and where it sits read aloud.
Its last 7 days open behind a tap, as a chart and as a table: a Wellness part from the source Readiness read, so the week matches its range, with a gap for a day with none and a value no body produces shown as left out and never drawn, and Form as the Athlete woke each day, from the Activities on the phone, since the Update sends no Form.
The gallery shows the range bar and the card and screen for seven made-up Athletes from `src/readiness/fixtures.ts`.
`maestro/readiness.yaml` walks it: the card on Home, the screen, a part's week and back.

### The Check-in

On a morning when how the Athlete feels could change today, TrainWise asks a Check-in, as [`GLOSSARY.md`](../GLOSSARY.md) names it, and the Athlete answers it in a tap on Home's Readiness card.
The server decides whether to ask and what, as the [wellness context](../backend/domain/contexts/wellness/README.md) describes; the phone only asks and keeps the answers.
The HealthCheckIn board could not be read when it was built, so it follows the question after an Activity: one card, a row of answers with words for each question, folding to what was said with Change.

- **Keeping it.** An Update's last page brings today's Check-in, or null on a day nothing is asked, and the phone replaces `check_ins` and its confirmed copy with it, so yesterday's never lingers.
  `src/readiness/check-in.ts` holds the questions' words and their answers, worse first, as usual, then better, and for soreness also It hurts.
  A question the phone has no words for is skipped, and a Check-in for another day than the phone's own is not shown.
- **Answering.** Each tap saves a `recordCheckIn` Command with that one answer, so it shows at once with or without signal, with the saved-form haptic and Saved for VoiceOver.
  Once every question is answered, the card folds to what was said, with Change, which asks them again.
  Today's Readiness takes in the answers only once TrainWise has worked it out again, so until an Update brings it the folded card says so.
- **It hurts.** Soreness that hurts opens `trainwise://pain` for the Check-in, which says "From today's Check-in" above Something hurts, and its Tell TrainWise sends the Pain Report inside `recordCheckIn`, so it reaches the same pain rule and Proposal.
- **Refused.** An answer that reaches TrainWise after its day has ended is refused and taken off the card, and Home's list of changes not saved says why.

`maestro/check-in.yaml` walks it: the Check-in on the card, an answer, Change, and soreness that hurts.
It plans a hard or long Workout today first, then makes yesterday a long run with enough load to put Form below its usual range, and last night short, through the fake Intervals.icu's webhooks, so the Check-in asks every question it can.
A day's Check-in is decided once, so it runs on a backend reset with `pnpm env:reset backend`.

## The Coach

The Coach tab is where the Athlete talks to the Coach, as the [coaching context](../backend/domain/contexts/coaching/README.md) describes, from option A of the Coach tab design canvas, with a new Conversation per question.
What waits for the Athlete's answer is in [Waiting for you](#waiting-for-you), behind the bell in the tab's bar, and the tab lists, in order:

1. **Ask about**: Why today's workout?, on a day with one, How was my week?, Change a workout, and Something hurts, which opens the pain sheet rather than a message, so it works with no signal.
2. **Earlier**: every Conversation, pinned ones first, the last pinned on top, then the rest newest first, each named by its first message, and an Archived row with how many are archived, which opens them, `trainwise://archived-conversations`.

The composer sits below them, in reach of the thumb, and Send fills only once there is something to send, so a Proposal's Approve stays the one filled button.
Asking anything starts a new Conversation, `trainwise://conversation/<id>`, above the tabs.

- **Answering.** `askCoach` in `src/coach/ask.ts` keeps the message in `coach_turns` before anything is sent, so its Conversation shows it, and Thinking, at once.
  It sends it to `POST /v1/coach/messages` with Expo's fetch, which streams where React Native's own does not, and `answerTurn` in `src/coach/answer.ts` writes each event into the same row as it arrives, through `turnAfter` in `src/coach/turn.ts`, so the screen follows the answer from the phone's database.
  It never writes over a turn an Update already settled, and it stops writing once the database closes, such as on signing out.
  Each tool the Coach uses shows as a line in words while it works, such as Reading your week, and folds into one line once it has answered.
  One message is answered at a time in a Conversation; when an earlier request is still answering it, the app asks again every 3 seconds for 2 minutes, then says the Coach is still answering and to try again in a few minutes, since the API takes a turn over only after 10.
- **A turn left unanswered.** The app keeps in memory which messages it is sending, `src/coach/in-flight.ts`, so a message whose app closed part-way shows as dropped, with Try again, rather than Thinking forever.
- **A Proposal.** One the Coach drafts shows in the Conversation as the same card as in Waiting for you, approved the same way, once the Update the app runs after the answer brings it.
- **A turn the Coach took on its own.** When the Coach prepared a Proposal unasked, for an Insight, as the [coaching context](../backend/domain/contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes, an Update brings its turn with the Insight's ID in `insight_id`, in a Conversation of its own titled "What TrainWise noticed, and a change for it".
  It shows a line saying the Coach looked into it without being asked in place of a question, since the Athlete asked nothing, then the answer and the Proposal's card as for any turn.
- **Settled turns** come with each Update, which asks for them with `?coachTurns=1`, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes, and replace the phone's own copy by ID, so past Conversations open with no signal and on a reinstalled phone.
  A cursor the API cannot read, such as one from a build it rolled back, starts the Update over from the beginning, once.
- **No signal.** While the last Update found no signal, the composer says the Coach needs a connection, and nothing is kept as if sent.
  A message whose answer was cut off says so, with Try again, which sends the same message ID, so the model is never asked twice.
  A turn that failed on the server is settled, so its Try again sends the question as a new message in the same Conversation.
  A request the API asked to slow down, or refused because the session ended, says that instead of a dropped connection.
- **This month's limit.** After an answer saying the Spend Cap was reached, the composer says the day the Coach answers again, from `pausedUntil`, and never what it costs.
- **Why today's workout?** With no signal or past the limit, it opens today's Workout, whose Why this workout reads the reasons the plan recorded.

- **Pinning, archiving and deleting.** A swipe right on a Conversation uncovers Pin or Unpin, and a swipe left Archive and Delete, through `SwipeRow` in `src/ui/swipe-row.tsx`, on react-native-gesture-handler's `ReanimatedSwipeable`.
  A swipe shows nothing until someone knows to try it, so a long press offers the same actions, through `ListRow`'s `actions`: on iOS as its own context menu, lifted from the row with a symbol beside each, from `@expo/ui`'s SwiftUI `ContextMenu` in `src/ui/row-menu.ios.tsx`, and elsewhere as a dialog; VoiceOver and TalkBack offer them as actions.
  Each is a Command, as the [coaching context](../backend/domain/contexts/coaching/README.md#pinning-archiving-and-deleting) describes, saved with `saveChange`, so it shows at once with no signal; `src/coach/conversations.ts` applies it to `conversations`, rebuilt from `confirmed_conversations` as any Command's table is.
  `conversationsOf` in `src/coach/turn.ts` sorts the lists: an archived Conversation stays under Archived only while no message is newer than when it was archived, so asking it something brings it back.
  Delete asks first, and erases the messages on the phone at once; an Update's list of deleted Conversations erases them on every other phone.

`maestro/coach.yaml` checks the bell counts what waits, asks a topic and a follow-up, finds the Conversation under Earlier and opens Something hurts.

## Fitness and Fatigue

Fitness, Fatigue and Form, as [`GLOSSARY.md`](../GLOSSARY.md) defines them, are worked out on the phone from the Training Load of the Activities it holds, by `conditionByDay` in `src/condition/condition.ts`.
On the phone rather than in the API, because then they open with no signal, move the moment an Update brings an Activity, and are a pure function a spec checks against numbers worked by hand.
The model, and Form's zones, are Intervals.icu's, which the [training context](../backend/domain/contexts/training/README.md) states.
Home and Analytics read the same live query, `readTraining` in `src/condition/training.ts`, and `conditionOf` works the days out once for both.
While any Activity on the phone has no Training Load yet, they say "Fitness and Fatigue appear after the next update" instead of numbers.

The words come from `src/condition/describe.ts`: the sentence over each chart, the line VoiceOver reads for it, the rows of its table, the readout of a day, and Form's zone.
Form on screen is the Fitness shown minus the Fatigue shown, so the three numbers always add up.
Home describes Form so far today, counting what is done today, as Intervals.icu does, so a morning session shows at once rather than tomorrow.
`src/analytics/hours.ts` adds up each week's time by Sport, Monday to Sunday, for Analytics and for Home's week.

The first Update after the `activity-load` migration fetches every Activity again, since the ones already on the phone came without their Training Load.

## Charts

Analytics, from board A-Analytics, shows Fitness and Fatigue as two lines, and hours per week as bars stacked by Sport, over 6 weeks, 3 months or 1 year.
The charts are small components in `src/charts` on react-native-svg, made by the method of the dataviz skill.
Each has a heading, a sentence saying what it shows, a legend naming every colour, a line VoiceOver reads in place of the drawing, and Show as a table, which swaps it for the same values in rows.
Above each chart a readout gives today or this week, and pressing and dragging across the chart, or tapping a bar, reads out that day or week instead; `useScrub` in `src/charts/scrub.ts` does this.
VoiceOver reads the readout as the chart's value, and swiping up or down steps a week at a time.
At the accessibility text sizes the axis numbers, which cannot grow, give way to a pointer to the table.
The table of Fitness and Fatigue has a row a week, with that week's highest Fatigue as its Peak, so a hard day between rows is not lost.

Fitness and Fatigue have their own colours, `fitness` and `fatigue` in `packages/brand/src/quiet.css`, apart from the Sports', since a colour stands for one thing.
The three Sport colours and those two pass the dataviz skill's validator together with `--pairs all`, in both themes, and Fatigue's line is also dashed, so none relies on colour alone.
Mobility's bars keep the muted grey, as everywhere else, and the legend names it.

Under Fitness and Fatigue, Pace and power gives two tiles from `src/analytics/performance.ts`, each a value, how it moved since the range's first week, and a sparkline with no axis, whose latest week is a dot in its Sport's colour.
Run pace at a heart rate is read at the top of running's heart rate Zone 2, where most easy running is, or at the band the range's runs spent most time in when none reached it, and rises as the Athlete gets fitter.
Best 20 min power is a ride's best 20 minutes.
Each week pools the four up to it, so one easy ride or hot run does not make a line jump, and a change is said only once two Activities were measured.
A range with no run measured at a heart rate, or no ride with power, says so in the tile.
The server works both out from each Activity's streams, as the [providers context](../backend/domain/contexts/providers/README.md#measuring-activities) describes.
VoiceOver reads each tile as one sentence and skips the sparkline, whose words are in it.

## Numbers and dates

A time, distance or pace reads the same on every screen, so an Activity's "1 h 25" on Home is never "1:25" somewhere else.
Every screen formats through `src/format/format.ts`, and nothing else turns a number or a date into words.
It re-exports [`@repo/contracts`](../packages/contracts/README.md)' `format.ts`, which the Coach's tools write their display words with too:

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
| Change     | "+3", "−7" or "0", such as Form, with the minus sign U+2212 |

The units are always metric; a setting for miles waits until an athlete needs one.
The format is British English on every phone, whatever its region, rather than following the phone's locale.
Every word in the app is English, and a Dutch decimal comma inside an English sentence, such as "12,4 km in 1 h 25", reads as a mistake.
The Coach quotes these words in its sentences, and one fixed format lets its words and the app's agree.
It also keeps the specs honest: Node and the phone ship different locale data, so a locale-driven format could pass in Vitest and read differently on a phone.
Dates and times are shown in the phone's own time zone.
Every request to the API names that zone, read from expo-localization each time so it follows a trip without a restart, or from `Intl` where that is missing, in its `Time-Zone` header, so TrainWise marks a Workout missed and sends Workouts to the watch by the Athlete's own days, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
When the app is translated, this module is the one place to change, by passing the person's locale to `Intl`.

## Notifications

A Proposal for a Missed Workout or for pain matters within a day, so when one arrives while the app is closed, the Athlete gets a quiet Notification that opens it, rather than finding it days later.
A Notification here is local: the app posts it itself after an Update, because remote push needs an Apple Developer team, which there is not yet.

- **Waking up.** `src/update/while-closed.ts` registers a background task with expo-background-task once a person's database is open, and the system wakes the app for it at most once an hour to run an Update.
  On iOS the system decides when, from how the phone is used, its battery and its signal, often overnight, and not at all when Background App Refresh is off or Low Power Mode is on.
  So a Notification can come hours after TrainWise drafted the Proposal, and opening the app is still the surest way to see one.
  On Android the task needs the app's process still alive, since it updates only a database the signed-in app has opened.
- **Once per Proposal.** After each Update, `tellOfProposals` in `src/notifications/proposals.ts` gathers every waiting Proposal of either kind, a change to the plan or a new Threshold, and `tell` in `src/notifications/notice.ts` posts a Notification for each one not yet in `told_notices`, then records it there under the kind `proposal`, with the Notification's identifier.
  `tellOfCheckIns` in `src/notifications/check-ins.ts` does the same for today's [Check-in](#the-check-in) while a question waits, under the kind `check-in`, opening Home, where the Readiness card asks it; it follows the Check-ins switch and quiet hours.
  `tellOfQuestions` in `src/notifications/questions.ts` does the same for each question about an Activity, under the kind `question`, as [The question after an Activity](#the-question-after-an-activity) describes; `tellOfWeeklyReview` in `src/notifications/weekly-review.ts` does the same for the [Weekly Review](#weekly-review), under the kind `weekly-review`, once per review, only while it is of last Week, and opening it; another kind adds its own kind, its words and the screen it opens the same way, and shares the permission, the background task and the tap.
  A question counts as held only while it waits, so one answered or past its last day loses its record and its Notification.
  One that arrives with the app in front is recorded without a Notification, because the app already shows it, in Waiting for you or, for a Check-in, on Home.
  One that arrives while the app is closed and may not notify yet is not recorded, so it still notifies once the Athlete allows it.
  A record goes only once the Proposal leaves the phone, not when it is answered, so an answer TrainWise refuses never notifies again; its Notification, if one still shows, goes with it, so it never opens an empty screen.
  The [Coach's settings](#the-coachs-settings) choose which kinds notify: one turned off records what arrives without a Notification, so turning it back on never brings old ones.
- **Quiet hours.** What arrives in them is scheduled for when they end and recorded with that Notification's identifier, so it comes then even with no Update, once; taking it away before then cancels it.
- **The daily reminder.** After each Update and each change to the settings, `scheduleReminders` in `src/notifications/reminder.ts` replaces the scheduled reminders with one for each of the next 7 days the current Season Plan has a Workout not yet done, at the Athlete's time, or when quiet hours end if it falls in them.
  A reminder never moves to another day: one whose quiet hours end the next day is left out, and the screen says so under its time.
  It is scheduled on the phone from the phone's own plan, so it reminds with no signal, and tapping it opens Home; without permission to notify none is scheduled.
- **Signing out.** Once the person's database closes, on signing out or erasing the account, everything scheduled on the phone is cancelled, so nothing of theirs comes later.
- **Asking.** The phone asks whether TrainWise may notify only with the app in front and a Proposal waiting, so the question comes when it means something, never at sign-in.
  It asks for alerts only, with no sound and no badge, and without waiting for the answer, so an Update or a pull to refresh never waits on it.
  It asks once on each phone, remembered in `expo-sqlite/kv-store` outside any person's file, since Android would otherwise let it ask again after a no.
  Saying no changes nothing else: no Notification is posted, and the Proposal still waits in Waiting for you and on the Plan tab.
- **Words.** A change to the plan reads "A change to your plan", with what it answers, such as the pain the Athlete reported or a missed workout; a new Threshold reads as its card does, such as "A new threshold power", with the value before and after.
- **Opening.** Each Notification carries its Proposal's screen, `/proposal/<id>` or `/threshold-proposal/<id>`, and `openTappedNotifications` in `src/notifications/notifier.ts` opens it over Home, whether the tap started the app or found it running.

The iOS simulator never runs the background task: expo-background-task reports it as restricted there and skips registering it, so try waking up on an iPhone.
On the simulator, a Notification and its tap can still be tried with `xcrun simctl push`, whose payload's `body` becomes the Notification's data:

```bash
echo '{"aps":{"alert":{"title":"A change to your plan","body":"Open it to approve or decline."}},"body":{"url":"/proposal/<id>"}}' |
  xcrun simctl push booted dev.trainwise.app -
```

## Working offline

TrainWise is opened at a trailhead or in a basement gym, so every screen reads from a database on the phone rather than from the API, and shows what the phone last had when there is no signal.

The database is SQLite, through expo-sqlite, with Drizzle describing its tables in `src/db/schema.ts`.
Each signed-in person gets their own file, `src/db/databases.ts` names it after them, so someone else signing in on the same phone opens a different one and never sees it.
Signing out closes the file and stops everything tied to it, so nothing is sent or fetched and no retry is left waiting, but keeps it on the phone.
Signing back in as the same person opens it again, and the changes still waiting in its outbox send.
The file goes only when the app is removed, or when the person deletes their account, as [Deleting an account](#deleting-an-account) describes.

Thresholds and Zones sit in `sport_thresholds`, with the resting heart rate in the one-row `athlete_profile`; each Update page carries them whole, and the phone replaces what it had, unless it already holds that same copy, by its `mirroredAt`.

The app fills it with an Update, asking the API for what changed since the last one, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes: once the database is ready, each time the app comes back to the front, when a person pulls a list down, and while the app is closed whenever the system wakes it, as [Notifications](#notifications) describes.
Each page is stored with its cursor in one transaction, so a phone that loses signal halfway carries on from the last page it stored.
Each page also carries the Import as it stands, which the phone keeps in `import_progress`, a table of one row, and while it says running the phone asks for another Update every 5 seconds as long as the app is in front, so the count and the Activities arrive as the Import stores them.
The phone counts as updated only once it has every page, and remembers why the last try failed, so the status line, `LastUpdatedLine`, can say "Offline · updated at 09:30".
That line shows only when it needs saying, from `statusLineOf` in `src/update/last-updated.ts`:

- **Offline, or an Update that failed**, in the caution colour with the offline icon, such as "Offline · updated at 09:30" or "Could not update · updated at 09:30".
- **Changes still saving**, "Saving 1 change…", while changes wait in the outbox and nothing says they cannot go.
- **Nothing new since an earlier day**, such as "Updated yesterday at 21:10".

Data from today with nothing waiting needs no line, since the mark in a tab's bar shows an Update while it runs, as [Tabs](#tabs) describes.
On a tab the line sits under the bar; other screens that show the Athlete's data, such as Readiness and a Forecast, keep it at the top of their content.
Offline, `ChangesNotice` counts what waits.

A screen reads with `useLiveQuery` from `src/db/live-query.ts`, which reads synchronously, so the first frame already shows what the phone holds, and reads again when a table it names changes.
It hears of a change through `watchTables` in `src/db/table-changes.ts`, which knows the database by the file name SQLite reports rather than the path it was opened at: SQLite follows symlinks, and on an iPhone, where the app's files sit under `/var`, a link to `/private/var`, the two differ, so screens once kept showing what they first read.
Every screen reading the same query moves to the new answer in the same frame, through `changeStore` in `src/db/change-store.ts`, so a screen never sees a change before the layout that guards it: setup's last step once sent itself back to itself that way, and its first Save and finish did nothing.
SQLite empties a table told to delete with no WHERE without calling the change hook that `useLiveQuery` rests on, so a screen would go on showing the rows; every whole-table delete goes through `clearTable` in `src/db/clear.ts` instead.
A change the Athlete makes is saved on the phone at once and sent later, as [Sending changes](#sending-changes) describes.

### Sending changes

An Athlete can add time off or set a goal at a trailhead with no signal, so nothing they change waits on the network.
The screen saves the change as a Command: the change as TrainWise's API understands it, named in [`@repo/contracts`](../packages/contracts/README.md#commands), such as `addGoalEvent`, with an ID made on the phone.
`saveChange` applies the Command to the phone's own tables, where it shows straight away, and adds it to the outbox, the `outbox` table, in the same transaction.

`src/outbox/send.ts` sends the outbox whenever it can: once the database is ready, after every change, each time the app comes to the front and when the phone gets signal back.
It sends the oldest Commands first, 50 at a time, and before each Update, so that Update already brings what TrainWise made of them.
Only one send runs at a time, and a change saved during one goes out in another round straight after it, so a Command is never in two requests at once.
A send that finds no signal or a failing API, a 5xx, tries again after 2 seconds, then 4, doubling to at most 5 minutes; it starts over at 2 seconds once a send works.
Signed out or a request TrainWise rejects, any other 4xx, waits for the next start or the app coming to the front instead, since trying sooner cannot help.
Each retry runs a whole Update, which sends first, so the status line catches up as soon as the changes go through.
The same Command sent twice is still harmless, because the API remembers every Command ID it has answered.

Each answer is stored as it arrives, in one transaction per batch.
An accepted Command stays in the outbox, still applied, until the next Update brings TrainWise's own result.
A refused one stays, marked refused with TrainWise's reason, and `ChangesNotice` on Home shows it as "A change was not saved", with the reason, until the Athlete dismisses it.
When TrainWise answers fewer Commands than were sent, one of them failed with an error, so the rest stay in the outbox and go again, in the same order, on the next try.
Each failed send, but not having no signal, counts against the first waiting Command, since it holds the rest back.
After 5, or at once when TrainWise rejects the request, `ChangesNotice` shows it as "A change could not be sent", in place of the count waiting, saying how many changes wait behind it, with Discard to let them go.

A Command can also record something on the phone that no Update brings back.
`COMMAND_ACCEPTS` in `src/outbox/commands.ts` runs once TrainWise accepts it, in the same transaction as the answer, and `COMMAND_DISCARDS` once the Athlete discards it as stuck, in the same transaction as the discard.
`recordWellness` uses both, so the phone knows which of Apple Health's summaries TrainWise has, and never makes a discarded one again until it changes, which would wedge the outbox again.

The outbox is a table in the phone database, so it survives the app closing, the phone restarting and an app update, whose migrations keep its rows.

#### What screens show

A table a Command can change comes in two: the one screens read, such as `activities`, and a confirmed copy, such as `confirmed_activities`, holding only what TrainWise sent in Updates.
What screens show is always the confirmed copy with every Command TrainWise has not yet confirmed applied on top, in the order the Athlete made them: the waiting ones, and the accepted ones whose result no Update has brought yet.
`rebuild` in `src/outbox/replay.ts` makes it so, by copying the confirmed rows back and applying those Commands again.
It runs in the same transaction as whatever changed the picture: an Update page, a refusal, or discarding a stuck change.
So a refused change disappears from the screen, an Update never overwrites a change still waiting, and an accepted change stays on screen until the Update with TrainWise's own version replaces it.

A confirmed copy per table was chosen over a confirmed value per row because rebuilding is then plain SQL, the same for every table, and a screen's queries never change.
It rebuilds a whole table rather than only the rows a Command touched, which is simpler and quick at one Athlete's size; with nothing waiting, an Update page writes both copies and nothing is rebuilt.

#### Adding a Command to the app

For #23, #24 and every screen after them, once the API has the Command, as [the sync context](../backend/domain/contexts/sync/README.md#adding-a-command) shows:

1. **The apply**, in `src/outbox/commands.ts`: what the Command does to the phone's tables, next to its name, written so running it again over the same rows gives the same result.
   Type-check fails while a name in `COMMAND_PAYLOADS` has none.
2. **The tables**, if the Command changes a table no Command has changed before: give it a confirmed copy in `src/db/schema.ts`, have `storePage` write Updates into the copy, add the pair to `REPLAYED` in `src/outbox/replay.ts`, and copy the rows over in the migration.
3. **The screen** saves it:

   ```ts
   saveChange(db, {
     name: 'addGoalEvent',
     payload: { id: newId(), name, on, priority },
   })
   ```

4. **Optional, what it records once accepted or discarded**, in `COMMAND_ACCEPTS` and `COMMAND_DISCARDS` in `src/outbox/commands.ts`, only when the phone must remember something no Update brings back, as `recordWellness` does.

`newId` makes a UUIDv7 from the phone's secure random source, for any record a Command creates; `saveChange` makes the Command's own ID.
A development build has a screen at `trainwise://changes` that saves the `noop` Command, which only the local API accepts, to try the outbox without a real change, asks for a Proposal with `draftTestProposal`, and moves the next run or ride, or the next hard or long one, to today with `planTestWorkoutToday`, and judges last Week kept or not with `judgeTestWeek`, all local-only too.

### Changing the tables

1. Change `src/db/schema.ts`.
2. `pnpm --filter mobile exec drizzle-kit generate --name <what-changed>` writes the SQL to `src/db/migrations`, and `migrations.js`, which bundles it into the app through `babel.config.js`.
3. Read the SQL, and commit it with the schema.

The app runs any migration the phone has not had before the first screen opens.
A phone can run an older build for weeks and then jump several versions, so a migration that has shipped is never edited: add a new one.

## Testing

- **Logic** is plain TypeScript with a Vitest spec beside it, `*.spec.ts`, which `pnpm --filter mobile tests` and CI run.
  Code that uses the phone's database runs in its spec against SQLite in Node, through better-sqlite3, with the same migrations the app runs.
- **Screens and journeys** are Maestro flows in `maestro`, run on a simulator.
  Each starts with `subflows/open-app.yaml`, which opens the app signed out, and points a development build at the local bundler.
  It expects the bundler on port 8081; when another checkout already has that port, start this one's with `--port 8082` and pass `-e BUNDLER_PORT=8082` to `maestro test`.
  `sign-in.yaml` signs in as one of Clerk's test addresses, so it sends no email, and needs the Clerk instance to sign people in with an email code alone.
  `delete-account.yaml` signs up a new test address on each run, since the User it erases stays in the development Clerk, so that instance must allow sign-ups.
  The development Clerk holds at most 100 Users, so delete the old `maestro-erased-` ones in Clerk's dashboard now and then.
  It then connects Intervals.icu against the local API's fake one, if the Athlete has not, so every flow after it starts on Home.
- **The building blocks** show together in the gallery, which a development build opens at `trainwise://gallery` and a release build never reaches.
  `gallery.yaml` photographs it page by page in the light and the dark theme.
  `pnpm --filter mobile e2e:gallery` takes those pictures at the default text size and again at iOS's largest accessibility size, into `mobile/screenshots`, then sets the simulator back.
  It changes the text size of the booted simulator, so run it with only one booted.
  Look at every picture: no test checks how a screen looks.

## Building a screen

A screen is made from `src/ui`: `Screen` for the safe area, scrolling, the link back and actions held in reach of the thumb, `Text` for every word, and the other pieces for the rest.
`Screen` keeps a bar at the top, from `src/ui/top-bar.tsx`, as iOS keeps its navigation bar: on a screen with a link back the bar holds it, and on a tab it holds the mark, the bell and the avatar, as [Tabs](#tabs) describes, and either way it stays as the screen scrolls.
A screen with neither has the bar lie over the content, unseen until the large title scrolls under it.
The title shows small in the bar once the large one is gone, faded with the scroll from Reanimated's `useScrollOffset`, so it needs no state; Home, a list rather than a `Screen`, and the Coach tab draw the same bar.
`Text` names Inter for each of its roles, title, heading, body, caption and label, because React Native has no default font, so text written with React Native's own `Text` shows in the system font.
Each role has its colour, muted for a caption and foreground for the rest, and `tone` changes it, since two colour classes on one element do not say which wins.
Each piece meets the same bar, so a screen built from them does too:

- Every control is at least 44 points and tells VoiceOver its role and label; icons beside words are hidden from it.
- Nothing is said by colour alone: a Sport shows its name, a Zone its number, and an error an icon and words.
- Text grows with the phone's text size and wraps rather than being cut off; rows of tiles give way to fewer columns, as `src/ui/layout.ts` decides.
- A part that stacks at the accessibility text sizes is laid out inside `Stacking`, from `src/ui/stacking.tsx`, which says whether it stacks and starts it afresh when the text size crosses into or out of those sizes with the app open.
  React Native keeps each part's flex basis from the layout before, so without that a stacked part brought back into a row keeps its height as its width, until the screen opens again.
  Lint refuses importing `stacks` from `src/ui/layout.ts` anywhere but `Stacking` and its spec.
- An `Icon` grows with the text too, up to twice its size, and given the role of the text beside it, or its line height in points for text set in another size, centres on that text's first line however far it wraps.
- A name such as Intervals.icu stays on one line in `Text` and `Button`, where at the largest text sizes iOS could otherwise break it at the dot or cut it mid-word.
- Motion is short and has a reason, as [How the app feels](#how-the-app-feels) describes, and all of it stops under Reduce Motion.

A new piece joins the gallery in the same change.

### How the app feels

TrainWise should feel like a coach you trust: calm, quick and precise, with a little delight only at moments that matter.
These pieces in `src/ui` carry that feel, so a screen gets it by using them rather than by animating on its own.

- **Motion**, in `motion.ts`: a button presses in over 150 ms, a new row or card fades into place over 200 ms, and a done mark settles in over 250 ms.
  Each is a Reanimated CSS animation or transition in a `style`, so it needs no effect and the React Compiler leaves it alone.
  Under Reduce Motion each one stops, and `useReduceMotion` follows the setting as it changes, since Reanimated only reads it at launch.
  Nothing else moves but the mark in a tab's bar while it updates, as [Tabs](#tabs) describes: no screen slides, bounces or counts up.
- **Haptics**, in `haptics.ts`: only four moments tap the hand.
  Approving a plan and a finished Workout matching today's plan are a success, a change or form refused is a warning, and a saved form is a light tap.
  Choosing, toggling and moving around stay silent, iOS's own controls keep their own, and iOS's System Haptics setting turns them all off; the app has no setting of its own.
  A simulator plays none of them, so a change to them is checked on a phone.
  Nothing calls the finished-Workout one yet; Home starts to when today's card turns to Done while the app is open.
- **Buttons that send something**, in `button.tsx`: when `onPress` returns a promise, the button ignores every tap until it settles, and after a moment shows a spinner beside its label, so nothing goes twice.
- **Waiting**, in `waiting.tsx`, `placeholder.tsx` and `wait-stage.ts`: a screen without its data yet shows a `Placeholder` shaped like the content, pulsing gently, and still under Reduce Motion.
  `Waiting` shows nothing for the first 300 ms, then the placeholder for at least 500 ms, so it never blinks, and after 10 seconds says the wait is taking longer than usual, with a way to carry on; the content fills in by itself whenever it arrives.
  A spinner with words, `LoadingState`, stays only for an action, such as connecting.
- **Saving**: a change shows as done at once, since it is stored on the phone, and interrupts only when TrainWise refuses it.
  After a form saves, `useSavedConfirmation` in `saved.tsx` shows a brief check beside the new value, taps the light haptic and tells VoiceOver, with no toast.
