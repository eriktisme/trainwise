# Console

The support console at `console.trainwise.dev`, where the owner answers an athlete's support question from one page instead of the production database.

It exists because support used to mean the owner's Neon account, which sees everything and logs nothing.
Today it finds an Athlete by email or ID, opens them for a reason the operator chooses, shows first what may be wrong with their account, has the usual repairs done again, and lists every look in the audit log; the other pages say they are not built yet.

## Running it

From the repository root: `pnpm env:start backend console`, then `pnpm env:info --json` for the `console` service's address.
Locally vinext's dev server serves the pages alone, with no Worker and no Access in front, reading the local backend's made-up athletes as the operator `local@trainwise.dev`, so it needs no login.
That operator exists only in the dev server: a production build holds no trace of it, and a page there with no checked operator fails.
Without the backend the pages still open, but none can show an Athlete.

## Checking it

```bash
pnpm --filter console tests   # the Worker's check of Access's token: a good one, none, another application's, another team's, a forged one, an expired one; that a page's operator is the checked one; that no reason is filled in for an operator; that the Athlete a search opened shows at their own address only; and that a failing check comes first
pnpm --filter console build   # vinext's production build, into dist/
```

## Deploying

The Deploy workflow deploys it as its own Worker, through `Website.Vinext` in [`backend/alchemy.run.ts`](../backend/alchemy.run.ts), with the Zero Trust pieces below.
Step 8h of [`backend/first_deploy.md`](../backend/first_deploy.md) is the owner's part: the email, and enrolling the Mac.

## Only on the owner's device

Off the owner's enrolled Mac, the console does not exist: nothing answers that it is there.

1. **No DNS record.**
   The Worker takes a route on `console.trainwise.dev/*`, never a custom domain, which would publish a record.
   Anywhere else the name answers `NXDOMAIN`, like any name that does not exist, and the `*.trainwise.dev` wildcard certificate means no certificate log names it either.
2. **A Gateway DNS rule finds it for the owner.**
   On a device enrolled in the account's Zero Trust team, Gateway answers the name with the zone's own edge addresses for the owner's email only, and the route serves it there.
3. **Access in front.**
   The console's Access application lets in the owner's email, by a one-time PIN, on a device that passes the enrolled-device check: Gateway filters its traffic, which the consumer WARP app's does not.
   Someone who guesses the name and sends a request straight to Cloudflare sees Access's login, never the console.
4. **The Worker checks Access's token itself.**
   Every request needs a token the team signed for this application, or the Worker answers `404` with nothing in it, so a route Access does not cover still serves nothing.
   Every page it serves is `Cache-Control: no-store`.

The Zero Trust team, `eriktisme`, is the account's only one: TrainWise's deploy owns it, its one-time PIN login and its device enrolment application, which admits the owner's email.
It was Casefile's until 22 December 2026, when Casefile left the account.

## What a newcomer cannot read from the files

- **Next.js on vinext, like the site.**
  The pages are written against Next.js's App Router and built by [vinext](https://github.com/cloudflare/vinext), as [site/README.md](../site/README.md) explains; `worker/index.ts` wraps vinext's handler, so the Access check runs first.

- **Components come from `@repo/ui`,** shadcn/ui on Radix, shared with the site; its README says how to add one.
- **Owner only, with no roles.**
  The console is built for one operator; a second person, and a Support role, is a decision still to make.
- **One search, on every page.**
  The top bar's field takes an exact email, an Athlete id or a ticket number, with the reason for looking, and shows the one Athlete or Ticket it finds or that there is none; [the backend's README](../backend/README.md#finding-an-athlete) has the rules.
  It submits as a POST, so an email never reaches a URL, a log or the browser's history.
  Pressing the Athlete it found opens them at once for the reason and ticket number of that search, as a second look with its own line.
  An answer shows only beside the query and reason it was asked with, so changing either takes it away.
- **The operator is not a Clerk user,** so the person reading athletes' accounts never sits among them.
- **It holds no secret and no database login.**
  It asks the backend's console API over a service binding, `BACKEND`, which reads one Athlete at a time, as [the backend's README](../backend/README.md#the-console-one-athlete-at-a-time) describes, and their health data only through the Health data tab.
- **Every call names the operator.**
  The Worker hands the email it checked to the page in a request header, set over anything the browser sent under that name, and `operator()` in `src/operator.ts` reads it.
- **An Athlete opens only for a reason, and each opening is an [Audit Line](../backend/domain/console/README.md).**
  Opened from the search, the Athlete is read by that press, a `POST`, and handed to the page in memory.
  Loaded any other way, `/athletes/<id>` first asks why, with nothing chosen, and reads the Athlete only when the operator presses Open, also a `POST`.
  So a page loaded, reloaded or fetched ahead by the browser reads nothing and writes no line, and no reason stays in an address to be used again by accident.
  Loading the page again, or going back to it, asks again.
- **An Athlete's page puts what is wrong first.**
  Five [checks](../backend/domain/console/README.md#the-checks) stand above the tabs: can the Coach answer, are all their Activities arriving, is Delivery working, is the plan in order, and do they have access.
  One that fails, or could not be checked, is open with its evidence, and a failing one with one fix that exists today; those that pass fold into one line.
  The header shows no name, since TrainWise stores none, and no app version yet.
- **A [Ticket](../backend/domain/support/README.md) opens with one press,** in the list or the search, which writes an Audit Line whose reason is the Ticket itself.
  Its address loaded any other way reads nothing until Open is pressed.
  The Tickets page lists numbers and times, never who wrote or what.
  The Athlete whose address it came from opens beside it with one press, recorded for that Ticket, under a line saying that an address does not prove who wrote.
  A reply is written below the emails and [sent once](../backend/domain/support/README.md#what-is-guaranteed) after confirming whom it goes to; one that was not sent stays in the Ticket with the reason and a button to send it again.
  Leaving the page with one unsent asks first, and it is never put in the browser's storage, since it may name health data.
- **Actions stand below the checks they change.**
  Each confirms the reason the page was opened for, then says whether [the job](../backend/domain/console/README.md#doing-something-again) ran and what its check says now against before.
  When a Connection is lost, one more emails the Athlete where to connect again, and never shows their address.
  Raising the Spend Cap also asks for the new cap, with none chosen, and says what the Athlete has cost so far and that it is a loss on them.
- **A tab is a folder of its own,** in `src/app/athletes/[id]/tabs/`, with its own server action, and `tabs/index.ts` lists those that are built.
  None is open at first: pressing one starts its read, which writes its own Audit Line, and coming back to it reads nothing again.
- **The Timeline tab lists what happened to them, newest first,** the newest 100 of everything or of one kind, under the days of their own time zone, with UTC beside each to compare with a log.
  Why a Draft or a Proposal was made says "Behind the health data gate", a Coach turn shows only its cost, and it says what TrainWise keeps no record of; [the backend's README](../backend/domain/console/README.md#the-timeline-tab) has the rules.
- **The Season Plan tab shows what became of a plan, not what it holds.**
  It has the Week's Training Load done, the Goal Events ahead without their names, and the newest 30 Versions and Proposals with what made each and how it was answered.
  What was planned, and why anything changed, can come from an illness or a Pain Report, so each says "Behind the health data gate", which the Health data tab opens.
- **The Activities and Delivery tab shows where something stopped:** Connections, recent Activities with what each matched, and what was sent to Intervals.icu and Hevy.
  It shows no Activity's name, since the athlete may have typed it, and says that Delivery ends at Intervals.icu; [the backend's README](../backend/domain/console/README.md#the-activities-and-delivery-tab) has the rules.
- **The Subscription tab shows whether an athlete who paid has access:** what TrainWise stored beside what RevenueCat says now, with a warning when they disagree, and this month's spend on the model; [the backend's README](../backend/domain/console/README.md#the-subscription-tab) has the rules.
- **The Health data tab is [the health data gate](../backend/domain/console/README.md#the-health-data-gate).**
  Pressing it reads nothing: it says what will be shown and asks for a reason and a ticket number, and only its button opens the data, for 15 minutes.
  The page holds what it read in memory alone, counts down, and drops it at the end, also while another tab is showing, or at once when the operator presses Close now, in any tab of the browser; loading the page again asks again.
- **`ReasonPicker` asks and `whyOf` reads the answer,** in `src/audit/`, for every form that looks at an Athlete or acts for one.
  Each other tab uses the reason its page was opened for, and reads only when it is pressed, not when the arrow keys pass it.
- **Times are in UTC,** like the logs in Grafana, and so are the days the Audit log page filters by and the day the Spend Cap starts over.
  Only a Workout's, an Activity's and a Goal Event's day, and the days of the Timeline, are the Athlete's own.
