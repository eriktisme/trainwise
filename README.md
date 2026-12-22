# TrainWise

TrainWise is a personal training coach on your phone for endurance athletes who run, ride and lift.
It tells you what to train today and why, brings in what you actually did from Intervals.icu and Hevy, and adjusts the plan when life gets in the way.
Running, cycling, strength and recovery count as one body's training, not four separate logs.

It is built first for one athlete preparing for a marathon and a long cycling event less than two weeks apart.
The coach explains every suggestion, and nothing changes the athlete's plan without their approval.

## What you will find here

- **The product brief**, [`PRODUCT.md`](PRODUCT.md): what TrainWise is for, who it serves first, what is in and out of scope, and what it must never do.
- **The glossary**, [`GLOSSARY.md`](GLOSSARY.md): the one meaning of each word TrainWise uses for its own ideas, such as Workout, Activity and Season Plan.
- **A mobile app**, in `mobile/`: Expo and React Native, with Expo Router for screens and Uniwind for Tailwind styling.
- **A backend**, in `backend/`: an API and a jobs Worker on Cloudflare Workers, Postgres on Neon behind Hyperdrive, the Training Engine that builds each Season Plan, and the Alchemy stack that deploys them.
- **The docs website**, in `docs/`: the public pages where an athlete learns what TrainWise does and how to use it, built with Mintlify and served at [docs.trainwise.dev](https://docs.trainwise.dev).
  A change to what the athlete sees updates its page in the same pull request.
- **The home page**, in `site/`: trainwise.dev, where someone deciding whether to try TrainWise sees how it gets them ready for race day and joins the waitlist, built with vinext on Cloudflare Workers.
- **Shared packages**, in `packages/`: the TypeScript and Vitest settings every workspace extends with the repository's own checks, and the contract, the shapes the app and the API send each other.

## What works today

The app shows the Home, Plan, Activities, Coach and Progress tabs.
Activities lists every Activity by week, with each week's time, filtered by Sport; Progress opens on the month's good news and a short index of its sections, Forecasts, Getting fitter, which shows how the Threshold, the next Goal Event's Forecast and the easy pace at one heart rate moved over the season and waits behind its flag, Easy and hard, which compares how the last weeks split between easy, steady and hard against the plan and also waits behind its flag, and Fitness and fatigue, each with its latest number and opening its own screen, where Fitness and fatigue holds the charts of Fitness and Fatigue, pace and power, and hours by Sport; Plan opens with the next Goal Event and how far off it is.
Home answers what to do today: the date with today's Readiness in a word, today's Workout or how it went, up to three coming days, and one line for the week, with what only matters for now, such as race week or a Check-in, above them.
Every tab has the same bar: the TrainWise mark, whose bars pulse while the phone updates and light up as the athlete pulls a screen down to update, then a + that opens Tell TrainWise, for pain, time off or a new Goal Event, a bell that opens Waiting for you with a count of what waits, and the avatar that opens their account.
Waiting for you holds a new Draft of the plan, every Proposal and question to answer, the newest Win, the Weekly Review and what TrainWise noticed, each answered in place.
A line under the bar speaks only when something is wrong or on its way, offline or changes still saving; when the app last updated shows only after a pull to refresh.

- **Signing in** with Apple, Google or email, through Clerk, and deleting the User and everything kept about it.
- **Consent before anything is read or sent.** Setup's first step says what TrainWise uses of the athlete's training and health data and why, and nothing is imported, read from Apple Health or synced until they tap I agree; Not now waits there, with a way to sign out or delete the account.
  The Coach tab says the Coach is an AI running on Claude, by Anthropic, and what it sends, and nothing goes to Anthropic, for an answer, a Workout Review or a Proposal it prepares, until the athlete turns it on.
  A Privacy screen in the account menu shows each answer, and turns the Coach and learning how the app is used on or off.
  Athletes who set up before this are asked once at their next launch.
- **A Season Plan** built by the Training Engine from the athlete's Goal Events, available days and time off, with today's Workout and the Week on the phone, today's done Workout shown against its plan with tomorrow's under it, which says why a Week leaves out its long session or its strength, and ends each Workout's reason with the Goal Event it is for and how the current Phase moved that Goal Event's range today; strength never takes the only time a Week has for riding or running.
  Accepting a new Draft changes the plan from its first day on, so every earlier Week keeps the Workouts planned for it then, with what was done, and its Phase counts on.
  Each Phase opens its weeks, and a new Draft opens a review of what it changes, the season, each Phase week by week and each week day by day, before the athlete accepts it.
  The athlete may decline a new Draft instead: the plan stays as it is, and what it was drafted from, such as a race added, stays saved and is listed as Not in your plan, which the Coach can explain, until they draft again or make another change.
  Two Goal Events close together share the weeks between them by Priority, then by Sport: the one that matters more, or the first of two in one Sport, keeps its whole recovery, and a second race with no taper left is raced at the end of it, while two equal ones in different Sports give the second its taper after a week to recover.
  The Draft says what each gave up and why, and a Forecast whose taper gives way says so and is slower for it.
  Every fourth week of Base and Build is a lighter recovery week, and a Draft made mid-season, such as after a new Threshold, carries on from the weeks already trained, so it never plans more than three harder weeks in a row.
- **What was done**, imported from Intervals.icu and Hevy and matched to the planned Workouts, with planned and done side by side.
  An Activity that syncs after the plan it came before was drafted reaches that plan through a new Draft, without pushing aside a Draft the athlete has not answered yet.
- **Wellness**, the athlete's sleep, resting heart rate and heart-rate variability, imported from Intervals.icu, and on an iPhone read from Apple Health once the athlete turns it on, as one summary a day.
- **Workouts on the watch**, sent to the Intervals.icu calendar, which passes them on to the athlete's watch.
- **A Strength Focus**, lower body or full body, chosen under What you train and in setup once strength is ticked; full body adds a push, a pull and a press to every strength session, in the same minutes.
- **Mobility sessions**, for an athlete who ticks mobility under What you train: one or two short sessions of stretches a week, held for time, planned last into the hours the Week leaves, on a free day or after an easy session, so they never take time from riding, running or strength; they stay on the phone, and a missed one is never made up.
- **Strength sessions in Hevy**, for an athlete who connects it through Hevy's own sign-in, offered in setup after choosing strength: the next two as routines, and each finished workout back within moments, as Hevy's webhook says it was saved, its sets, reps and weights shown on its Activity.
- **Moving, swapping, shortening or easing a Workout by hand**, on the phone and offline, applied at once with no Proposal and an Undo: hold a Workout on Home's Next list or in the Week and drag it to any day from today to the end of next week, within its Week or into the next, where each refused day says which rule it would break, or tap Move or change on the Workout's screen for the same days as a sheet; a drop on a day with a Workout asks to swap them or keep both, both only where the rules allow; the days come with each Update, a Workout a change made offline could affect waits for the next one, moving back is always allowed, a change the plan no longer allows goes back with the rule named on Home, and the plan's history of changes shows it as the athlete's own.
- **Changing a strength session by hand**, for an athlete with Hevy, on the phone and offline, from today to the end of next week: each exercise's sets and reps within the range its rule sets, a swap for a close match or any strength exercise in their Hevy list, and the order, within what the Week's training load holds; the change reaches the session's Hevy routine and lasts until a new plan plans that session differently.
- **Exercises the athlete likes and avoids** from their Hevy list, marked on an exercise's sheet, after a swap, under What you train and in setup after Hevy connects: the next Draft puts each liked one in place of its closest exercise and never plans an avoided one, each session saying why, and the Coach knows them.
- **Activity Questions**, the one question about an Activity that departed from its Workout, answered in one tap in Waiting for you or on the Activity's screen.
- **Proposals** the athlete accepts or declines before anything changes: easing the coming days after pain, today included while the athlete has not trained yet, a missed Workout, a change the athlete asked the Coach for, a new Threshold, an easier day when Readiness says to go easier, or a Threshold Test in place of a hard session once a Threshold set more than six weeks ago has not been shown by recent runs or rides, whose completed result, run hard, alone proposes the new Threshold: a ride's power, or a run's pace and threshold heart rate.
- **Bests**, behind a flag while they are judged: the athlete's fastest runs from 400 m to a marathon and their best ride power from 5 seconds to an hour over the last 12 months, in Progress, with each new one marked there and on the Activity that set it.
  An effort past what any person has done, such as from a GPS glitch, never counts, and the athlete can hide any other false best from its Activity, one effort or all of them, and bring it back from the same place.
- **A Forecast for each Goal Event**, a range of what the athlete could likely do with how sure TrainWise is, shown in Progress's Forecasts and on the Goal Events screen, and in full on its own screen, which the Goal Event's own day in today's plan also opens.
  A Forecast uses its course, which the athlete gives on the Goal Event as how hilly it is, Flat to Mountainous, or as its exact total climbing, which narrows the range; a ride's also uses their weight from Intervals.icu; and every Forecast learns from how the athlete raced: an Activity that carried out a Goal Event, or that Intervals.icu marks a race, moves later ones by how much faster or slower they raced than their training said.
- **What to work on**, behind a flag while it is judged: for each Goal Event ahead, in Progress, its Strong Point, what most helps, and its Limiter, what holds its Forecast back most, each with its number and what would help, from the longest recent run or ride, the Threshold against what the Target needs, how far heart rate drifts over long sessions, and the Kept Weeks of the current Phase.
  It waits until three Weeks of the plan are behind the athlete and a long session has heart rate, and says so; the Forecast's Holding it back list puts the Limiter first, and one button asks the Coach about it.
- **Race Week**, a screen for the seven days before an A or B Goal Event with its Pacing Plan, what is left of the taper and a Fuelling Checklist, reached from Home.
- **Fuelling on long Workouts**: a run or ride longer than an hour says what to eat before, during and after, the gels or bananas to take, how much to drink and when to add electrolytes, in the same words as Race Week's Fuelling Checklist, and the Coach can say the same.
- **Notifications** the phone posts itself after an Update: one for each Proposal and each Activity Question, a daily reminder of the day's Workout, and one on a morning a Check-in is asked.
- **Coach Settings**, where the athlete chooses which Notifications they get, for Proposals, Activity Questions, Insights, Workout Reviews, Check-ins and the daily reminder, the reminder's time, quiet hours, and what the Coach may do on its own.
- **A Today widget** on the iPhone's home screen, small and medium, and Lock Screen: today's Workout with its length, its steps and whether it is on the watch, a rest day with the next Workout, or how a done one went, written a week ahead on every launch and Update so the day turns over at midnight with the app closed, saying how old a day is, and showing only a sign-in line once signed out; tapping it opens today's Workout, or Home.
- **Export your data**, in the account menu: the athlete's weeks as judged, with each Weekly Review's look back, every Proposal with what it changed, why and their answer, each Goal Event's Forecast week by week with how sure TrainWise was, and the Activities counted, shared as one JSON file from the week they joined; or fetched by a script of their own for any range of weeks with an Export Token, which only reads the Export, works for 90 days unless renewed, can be deleted at any time, shows when it last fetched the Export, and is kept only as a fingerprint, so it is shown once.
  `pnpm --filter backend export:weeks` writes it for the owner's machine with a token passed in through `op run`, and refuses a path git would commit.
- **Offline first**: the app reads and writes its own SQLite database and sends its changes when it has a connection, so nothing waits on the network.
- **Product analytics and feature flags** through PostHog EU: the app counts a few things the athlete does, such as accepting a Proposal or asking the Coach, tied to their account and never with a health value, a Coach message or a Workout, and only once the athlete tapped Allow in Setup's last step or in Privacy, which the server keeps with the athlete so it follows the same answer; with no answer nothing is sent, and deleting the account deletes them too.
  Under the same answer the server tells PostHog whether each Week that ends was kept, and nothing more, so the Kept Weeks rate and retention can be measured without the app open.
  A new feature can wait behind a flag, turned on for one athlete first.

The server already judges each day's Readiness from Form, Wellness and Check-ins, each against the athlete's Usual Range, and decides on which days a Check-in could change it.
It uses the Wellness from Apple Health on mornings Intervals.icu has none, each source against its own Usual Range, and flags a night's sleep or a resting heart rate where the two truly disagree, which the Readiness screen says.
The phone shows today's Readiness as a word on Home's date line, and each part of it on its own screen.
On a day a Check-in is asked, the athlete answers it in a tap on Home, above today's Workout.

The server also judges each Week once it ends, on Monday morning where the athlete is, a Kept Week when they did at least about 80% of its planned Training Load, with rest days and Interruptions counting as kept.
From then until the next Monday, each Update carries that Week's Weekly Review: whether it was kept and how many of the Phase's Weeks were, the Training Load done against planned, the smaller Wins it brought, and how it moved each Forecast of today, then the Week just begun with its Workouts, its hardest day and any waiting Proposal that would change it.
It asks for nothing itself, and its Notification has its own switch in Coach Settings.
The phone shows it on its own screen, opened from a row in Waiting for you until it is first opened and from one Notification on Monday morning, after quiet hours: the verdict first, said plainly and without blame when the Week was not kept, then the Training Load against the 80% line, the Phase's count, each Forecast's move and the smaller Wins, then this week day by day with its hardest day, and the waiting change with Review the change.
After two Weeks in a row above about 120% of their planned Training Load, it offers more Availability as a Proposal that raises the hours a Week to fit what the athlete did, with an Insight pointing at it, unless Fatigue is rising faster than planned; accepting it raises the hours and drafts the season again for them, and declining it is never asked again for the same Weeks.
The phone shows it as any other Proposal; the Insight has no words on the phone yet, so it is skipped.

The server can also explore a what-if on a copy of the Season Plan, a Scenario: more or fewer hours of a Sport, a missed week, another Priority for a Goal Event, another strength session or less volume, planned by the Training Engine and compared with the plan as it is, week by week and at each Goal Event, without changing the real plan.
On the phone, Explore a what-if beside the Season view's status opens the What if screen: the athlete picks a what-if, sets it in a sheet, and reads what it does to each Goal Event, which Weeks it changes and what it gives up, then can make it a Proposal and accept it as any other.
Exploring needs a connection, since the Training Engine plans it on the server.
The Coach explores one when asked what a change would do, such as missing a week or doing both Goal Events, answers from the comparison, and offers to make it a Proposal; one that changes too much of the season for a Proposal it says it cannot propose.
Asked to change the exercises in one strength session, the Coach drafts a Proposal from the exercise catalogue or, for an athlete with Hevy, from their Hevy exercise list, custom exercises included, which it searches by name; the Training Engine sets the sets and weights, sizing an exercise it has no rule for from the closest one in its catalogue, and accepting it updates that session and its Hevy routine.
When the athlete tells the Coach they can train on a day of their time off after all, such as a travel day they now have time on, it drafts one Proposal that moves the Workout there and takes that day out of the time off, shortening or splitting it, checked by the Training Engine against the time off as it would be; the card says so, and accepting it changes both, with no new Draft left to accept.
The Coach never moves a Workout into time off on its own.
Time off that is not medical, a holiday, travel, a busy period or gear out of use such as a bike in for repair, may name the sports the athlete can still do, picked in the time off form or drafted by the Coach for them to add with a tap: those days then plan only those sports, each growing at most 10% over its busiest recent Week, and adding it from the Coach brings the new Draft into the chat to accept.
The Coach answers on training and what is close to it, sleep, recovery, gear, race logistics and general sports nutrition, and declines the rest; on signs of an emergency, a crisis, losing weight fast, pregnancy, medication or an athlete who says they are young, it is told to give no plan or number and to point to the people who can help.
Asked about a Week, a Workout against its plan, Readiness or a Forecast, the Coach answers in a sentence or two beside a card of the athlete's own numbers, which the server builds from the same tool answer the Coach read; the card is kept with the answer, opens the screen it stands for, says when the phone's data changed since, and never sits beside an answer about pain.

After each Update, the server also notices what the athlete should know before they ask, each kept as an Insight until it passes: Fatigue rising for longer than planned, a Threshold that has likely moved, a Threshold Test offered for a stale Threshold, a Forecast drifting away from its Target, Missed Workouts on the same weekday, and several low Readiness mornings in a row.
The phone shows each with what waits for the athlete: on the Proposal it suggests, or as a row of its own in Waiting for you, each opening a sheet with its numbers, a way to ask the Coach, and Dismiss, which holds on every phone.
Each notifies once, or with its Proposal in its words, unless the athlete turns Insights off in Coach Settings.
The server also notices what went well, each a Win kept for a week: a Threshold raised by a Threshold Proposal the athlete approved, a Forecast reaching a time Target for the first time or its range narrowing, the longest long run or ride of the plan done, a Phase completed, and a new best, an Activity faster or more powerful over one of the distances or durations of Bests than every effort in the 12 months before it.
The phone shows the newest Win as good news in Waiting for you, with its numbers and a sheet to ask the Coach about it or dismiss it everywhere.
Only a Threshold up, a Target reached and a Phase completed post a Notification; the other Wins wait for the athlete to open the app, and for the Weekly Review.
When a new Insight calls for a change and nothing waits for it yet, a weekday missed again and again, Fatigue rising or a Forecast drifting, the Coach looks into it on its own: it explores the alternatives the Training Engine offers and leaves one Proposal with its explanation, which the Insight then points at, so the athlete only reads it and accepts or declines it.
It does so once per Insight, never past 80% of the month's Spend Cap, and not at all when the athlete turns off preparing Proposals in Coach Settings; its turn shows as a Conversation of its own, saying the Coach looked into it unasked.
Since nobody waits on it, it works through Anthropic's Message Batches API at half the cost, so the Proposal can arrive minutes to hours after the Insight, which waits in Waiting for you meanwhile.
When a finished Workout stands out, the server also has the Coach write a Workout Review of it: one cut short, stopped before its repeats, well under its targets, clearly ahead of them, or rated about 3 or more points from the effort it intends.
It waits until any Activity Question about it is answered or has expired, may leave one Proposal while preparing Proposals is on, and adds to the review once when a rating changes what it says; it is written only while the Coach may look at Activities, never past 80% of the Spend Cap, and its Notification has its own switch in Coach Settings.
It waits in Waiting for you behind the bell, as a card with the Workout and the review's first sentence, and notifies once.
Read it opens the whole review with the Workout drawn planned against done, its main set, time, load and effort, the line added after a rating, and the drafted Proposal with Review the change, or Ask the Coach about it, which opens the review's own Conversation.
Once read or dismissed, on any phone, it stops waiting and stays one tap away on its Activity, which says so in one line when the Spend Cap kept the Coach from writing one.
After an A or B Goal Event, the server recaps the race as an Insight, its time against the Forecast range and the Targets, and offers recovery sized to how long the race took as a Proposal the same day; a later Goal Event keeps what the Season Plan already gave it.
Once that recovery ends with no Goal Event ahead, an Insight asks what the next one is; with another still ahead, the plan simply carries on to it.
The app shows the race on a screen of its own, opened from Home after it and from the Goal Event's Forecast: the time against the Forecast range and the Targets, what later Forecasts take from it, and the recovery Proposal with why it is offered.
Once recovery is over, that screen asks what is next, and the athlete adds a Goal Event or says not yet.
Its share button makes an image of the result alone, with no health or training data, for the phone's share sheet.

The Coach, which answers questions about the plan on Claude Opus 5.5, runs in production on the server.
The athlete sees the steps it takes while it reads, then its answer in one piece once written, never its notes to itself about what to look up.
Its tab in the app shows for everyone, and its scores against the Synthetic Athletes come from `pnpm --filter backend coach:eval`.
When the athlete tells it something hurts, the Coach drafts a pain report in the Conversation, and nothing is reported or eased until the athlete taps Report it there, which works with no signal.
The athlete can pin a Conversation to the top of the Coach tab with a swipe right, and archive or delete one with a swipe left, or a long press; an archived one comes back when they ask it something new, and a deleted one is erased from every device.

Someone who has not signed up can read on trainwise.dev how TrainWise plans running, riding and strength as one body's training, forecasts a race, plans race week and sizes recovery, and join the waitlist for an invite, which Clerk keeps once Cloudflare Turnstile has checked a person sent it; joining needs JavaScript.
Joining can also ask for the season log by email, a separate choice confirmed through a link Brevo emails: once confirmed, TrainWise keeps the address and when, Brevo sends the log, and its unsubscribe link removes the address from both.

Anyone can see on status.trainwise.dev whether the API, Sync and the nightly run are working, from Better Stack, which checks TrainWise from outside and emails the owner within minutes when one of them stops.

Not built yet: Notifications sent from the server rather than posted by the phone, Health Connect, Live Activities, and connecting a watch directly rather than through Intervals.icu.
Each arrives with the first feature that needs it.
TrainWise serves individual people: each person owns their own data, and there are no organizations.

## The stack, and why

| Choice                                                 | Why                                                                                                                                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo and React Native                                  | One TypeScript codebase for iOS and Android that shares types with the backend, with native modules such as Apple Health.                                 |
| Offline-first: SQLite on the phone, synced to Postgres | Today's workout, the plan and the workout player must work out on a run or ride with no signal, and a check-in or an approval never waits on the network. |
| Cloudflare Workers, Hono, Neon Postgres, Drizzle       | The API answers near the person, and Postgres keeps the data relational.                                                                                  |
| Claude, through Cloudflare AI Gateway                  | The Coach answers in plain language from what the Training Engine recorded, and the gateway holds the Anthropic key so no Worker does.                    |
| Alchemy                                                | The cloud set-up is TypeScript, in the same repository and type-checked with the code it deploys.                                                         |
| Clerk                                                  | Sign in with Apple, Google or email on the phone, verified on the Worker.                                                                                 |
| Sentry                                                 | Crashes and errors from the phone and the Workers in one place.                                                                                           |
| Turborepo, oxlint and oxfmt                            | One command runs each check across every workspace, only where a change reaches.                                                                          |
| Vitest and Maestro                                     | Vitest for logic, on both sides; Maestro flows for the app on a simulator.                                                                                |

## Running it

You need Node 26, which `.nvmrc` pins for nvm and fnm, pnpm 12 and Docker.
For the app on a simulator, Xcode or Android Studio too.

```bash
pnpm install
pnpm env:start backend   # Postgres, the API, the jobs Worker and a fake Intervals.icu, on ports of their own
pnpm env:info --json     # where each service is running
pnpm --filter mobile ios # builds the app and opens it in the iOS simulator
pnpm --filter mobile e2e # the app's Maestro flows, with the simulator running
pnpm env:stop
```

Each checkout gets its own ports, through [`@evandam93/dev-env`](https://github.com/eriktisme/dev-env), so several can run side by side.
The fake Intervals.icu's Worker also serves a fake Hevy, Clerk and Claude.
Locally the Coach talks to the fake Claude by default, so running it spends nothing.

CI checks every pull request: formatting, keys, boundaries, lint, types, unit tests and the backend integration tests the change reaches, and a pull request merges once every check is green.
It starts no simulator, so the Maestro flows are run by whoever changes the app.
A pre-push hook checks the files you changed before they leave your machine.
While working, run only the tests for what you change:

```bash
pnpm --filter backend tests        # one package's unit tests
pnpm tests:integration:affected    # the backend scenarios your change reaches, in Docker
```

A person deploys the backend by starting the Deploy workflow on GitHub; [`backend/README.md`](backend/README.md#deploying) says how, and [`backend/first_deploy.md`](backend/first_deploy.md) sets up a new account.

## How it is laid out

| Path                         | What it holds                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `PRODUCT.md`                 | The product brief                                                                                     |
| `GLOSSARY.md`                | The meaning of each word in TrainWise's own language                                                  |
| `mobile/`                    | The Expo app, with its Maestro flows in `mobile/maestro/`                                             |
| `backend/domain/contexts/`   | The bounded contexts: athletes, coaching, planning, providers, sync, training and wellness            |
| `backend/domain/engine/`     | The Training Engine, which builds and adjusts Season Plans                                            |
| `backend/domain/simulation/` | Synthetic Athletes and seasons fast-forwarded through the engine, so nothing is tested on real data   |
| `backend/domain/`            | Also the database, erasure, the outbox and the platform code: logging, sign-in, errors and time zones |
| `backend/workers/`           | The API and jobs Workers                                                                              |
| `backend/tests/`             | The end-to-end scenarios, a fake Intervals.icu, Hevy and Claude, and the Coach's scores               |
| `backend/alchemy.run.ts`     | The cloud set-up                                                                                      |
| `docs/`                      | The public docs website for athletes, one page per file                                               |
| `site/`                      | The trainwise.dev home page and its waitlist form                                                     |
| `packages/config/`           | Shared TypeScript and Vitest settings, and the repository's checks                                    |
| `packages/contracts/`        | The request and response shapes the app and the API share                                             |
| `.github/workflows/`         | CI on every pull request, and the Deploy workflow a person starts                                     |
| `.claude/skills/`            | How agents working here design screens, write docs and docs pages, and name things                    |

The owner also keeps private notes, such as their personal goals and the build plan, in a `.private/` folder kept out of git, so it is not in this repository.
