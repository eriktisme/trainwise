# The audit log

Every time someone at TrainWise looks at an athlete's data in the [support console](../../../console/README.md), a line records who looked, when, at whom, what they opened and why, and nobody can change it afterwards.
The console is only acceptable because it is accountable.

It is not a bounded context, since it holds no part of an athlete's training; it is the record of what operators did, in a Postgres schema of its own, `console`.

## An Audit Line

| Column          | What it holds                                                                    |
| --------------- | -------------------------------------------------------------------------------- |
| `id`, `at`      | Its number and its time, both given by the database, so no line can be backdated |
| `operator`      | The email Access verified                                                        |
| `athlete_id`    | Who it is about, or null for a search or a Ticket that found no one              |
| `erased`        | Whether that ID is now a random one, because the Athlete was erased              |
| `action`        | What was done, from `AUDIT_ACTIONS` in `@repo/contracts`                         |
| `reason`        | Why, from `AUDIT_REASONS`: a ticket, an incident, an email or checking a fix     |
| `ticket_number` | The ticket it was for, if any                                                    |

There is no free text, ever, since free text gathers personal data: a search records that someone searched, never what they typed.
`recordAudit` refuses an entry off those lists, because a line can never be corrected.

## What is guaranteed

- **No look without a line.**
  The line and the read share one transaction, and the line goes first.
  If it cannot be written, the read never runs; if the read fails, the line goes with it.
  If the answer is lost on its way back, the line stays though nothing was shown, so the log can say too much but never too little.
- **No page or tab stalls an erasure.**
  A look shares the User's lock, which erasing their account waits for, so once its line is written, each query of a page or a tab may take at most a second, `QUERY_TIMEOUT_MS`, waiting for a lock included.
  A search has no such limit, since after its line it only reads again the one row it found.
  A tab whose query is stopped shows nothing and leaves no line, as when its read fails.
- **No line is changed.**
  `trainwise_console` may add a line and read them all, `trainwise_console_health` may add only that it read or closed what is open, `trainwise_console_tickets` only what was done to a [Ticket](../support/README.md), and none holds `UPDATE`, `DELETE` or `TRUNCATE`.
  A line names the Athlete the same transaction looks at, or no one, so it cannot be about somebody else.
  The database's owner can still change anything, as with every table.
- **No reason nobody gave.**
  Every look takes its reason as an argument with no default, and the console asks for it with nothing chosen.
- **An erased Athlete's lines stay and point to no one.**
  The erasing transaction moves all their lines to one random ID, so the log can still say that the same person was looked at twice, as [erasing an account](../erasure/README.md#the-audit-log) describes.

Reading the audit log itself writes no line, since it shows no athlete's data.
Opening the Audit tab of one Athlete does, and each older page read there is another look, so another line.

## The checks

Most support questions come down to a handful of failures, so opening an Athlete answers five questions first, `checksOf` in `checks.ts`, each from what the context that owns it exports.

| Check                                | Passes when                                                                                                                    | Could not check when, beside a fault or a timeout                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `coach`: can the Coach answer?       | The Athlete has access and has it on, and this month's spend is below the Spend Cap, counted as the Coach counts it            | -                                                                                                |
| `activities`: are they all arriving? | Intervals.icu is connected, no Connection is lost and the Import finished                                                      | The Import is still running, or none ever ran, as for a Synthetic Athlete                        |
| `delivery`: is Delivery working?     | Intervals.icu is connected and works, so does Hevy if they connected it, and nothing sent to either failed or stopped half way | Nothing is on record as sent to one they connected, which may be right, as in a week of strength |
| `plan`: is the plan in order?        | A Season Plan is accepted and no Draft waits                                                                                   | -                                                                                                |
| `access`: do they have access?       | `whyNoAccess` gives no reason against it, so a subscription, free time or no launch day yet                                    | -                                                                                                |

- **Never a guess.** A check that cannot be answered says "Could not check" and why, never pass or fail.
- **One cannot spoil another.** All run in the look's own transaction, so no read comes without its Audit Line, and Postgres refuses everything after a failed query.
  So each check has a savepoint, rolled back when it fails.
  They run one after another, so a stalled one holds the page up by about the second [each query may take](#what-is-guaranteed).
- **A fault is reported.** One that breaks is logged as `<name> check failed` and sent to Sentry; one that only took too long is not.
- **No line of their own at first.** They are part of opening the page, `opened_athlete`; running them again, or reading a tab, is another look.
- **One is missing.** Whether their app is current waits until TrainWise stores an app version.

## Doing something again

Most of what a check finds is put right by a job TrainWise already has, so an operator can ask for it at once.
`askAgain` in `do-again.ts` queues it:

| Action                 | The job                                      | Its check    |
| ---------------------- | -------------------------------------------- | ------------ |
| Sync Activities        | `catch up activities` and `match activities` | `activities` |
| Deliver the Week       | `deliver workouts`                           | `delivery`   |
| Fetch the subscription | `read entitlement`                           | `access`     |

- **Syncing also matches again what is already stored.** Fetching alone matches only what changed, so a fix to how an Activity compares with its Workout would wait for the night.
  Test: `compares the Activities already stored with the plan again`.
- **The line and the message share one transaction,** so no job is asked for without its Audit Line.
- **Never more than is known.** The console API asks the jobs Worker to relay the message, waits at most ten seconds for the job, `OPERATOR_WAITS_MS`, and answers that it ran, still runs or gave up.
  A job that ran may have sent nothing, as when a later one takes over, so the page runs every check again, as another look, and leaves it to them to say what changed.
- **Pressing twice is harmless.** An ask within the same minute for the same Athlete finds the first one's message, and says so.
- **Nothing is asked for a Synthetic Athlete,** who has no account anywhere; an erased one is no longer found.

What only the Athlete can put right, a lost Connection, they are [emailed about](../support/README.md#what-trainwise-sends).

## Raising the Spend Cap

`raiseSpendCap` raises one Athlete's [Spend Cap](../contexts/coaching/README.md#the-spend-cap) for the current month.
A raise is added, never changed, and the month's highest counts.
Its `raised_at` is its Audit Line's time, which finds the amount.

## The Activities and Delivery tab

`openDeliveryTab` in `delivery.ts` answers where a missing run or a Workout that never reached the watch stopped.

- **It never disagrees with the checks.** Both list Connections and Deliveries through `shownConnectionsOf` and `shownDeliveriesOf` in `checks.ts`, and the second alone decides which Delivery is `wrong`.
- **Nothing records when a Provider was last heard from.** A quiet night leaves no trace, so the tab says so, and shows when the newest Activity from each was first stored instead, under that name.
- **Each list holds at most 30 rows** and says when more exist; Deliveries that went wrong come first, so none is cut off.

## The Subscription tab

`openSubscriptionTab` in `subscription.ts` puts what TrainWise stored of a subscription beside what RevenueCat says at that moment, for an athlete who paid and cannot use the Coach.
`subscription.integration.spec.ts` and the athletes context's `entitlement.spec.ts` hold these rules:

- **Looking changes nothing.** The jobs Worker, which holds RevenueCat's key, answers through an entrypoint that can only read, so what it says is shown and never stored.
- **RevenueCat is asked after the look.** The Audit Line is written and the User's lock let go first, so a slow RevenueCat never holds up an erasure.
- **A warning is a real difference.** It compares only what is stored with what RevenueCat answered: whether each gives access, and the details when both do.
  A store's hour to renew is no difference, nor is free access before launch, which TrainWise gives and RevenueCat never knew of.
- **No answer is no difference.** RevenueCat being down, slow, busy or without that customer each says so, with what is stored still shown.
- **A sandbox purchase says so,** beside RevenueCat's answer, since nobody paid for it; it is not stored and gives access like any other.
- **The offer is missing,** since neither RevenueCat's API nor TrainWise's database says which one a subscription was bought with.

## The Timeline tab

`openTimelineTab` in `timeline.ts` puts what the contexts store in one order, so the owner can say what happened on a day.
`timeline.integration.spec.ts` holds these rules:

- **It invents no time.** Sign-ins, and each change of a Connection, a subscription or a Delivery, come from [the account's history](../contexts/athletes/README.md#account-history).
  One RevenueCat gives no time for is listed when TrainWise learned of it, and says so.
- **Nothing is listed twice.** What stands today is added only where the history lacks it: from before it began, or a Delivery still being sent.
- **No gaps.** Each source reads its newest by the time it is listed under, one more than the tab shows, so a cut list never makes older events look complete.
- **No health data.** It never says why a Draft or a Proposal was made, or that a Proposal was withdrawn.
- **Days are the Athlete's,** in the zone their phone last sent, or UTC without one.

## The health data gate

An athlete's health data is closed to every other page.
When a question cannot be answered without it, an operator opens one Athlete's for a short while, with a reason and a ticket number.
`health.integration.spec.ts` and `domain/db/roles.integration.spec.ts` hold these rules:

- **The opening is an Audit Line,** `opened_health_data`, so there is no grant without its line, and nobody can lengthen, backdate or move one.
  Opening again is a new line with its own reason, and an erasure closes what is open, since it moves the lines to a random ID.
- **A closing is one too,** `closed_health_data`, and ends every opening by that operator of that Athlete with a lower number, so in every tab; numbers decide, since two lines can share a time.
- **Two logins, and neither is enough alone.** `trainwise_console` writes the opening and can read no health data; `trainwise_console_health` reads and closes what is open and can open nothing.
  Keep them apart: never grant one what the other is for.
- **The database refuses, not only the Worker.** Every policy of `trainwise_console_health` looks for an opening by this operator, of this Athlete, that was not closed and has not ended by the database's own clock; the console's countdown only shows it.
- **Each read adds a line of its own,** `read_health_data`: the opening says it was allowed, and only a read says that something was shown.
- **Judgements, not measurements.** What was measured, IDs and the athlete's own words stay in the backend.
  A reason leaves it as a sentence, made only of days, numbers and words listed in `reasons.ts`.
  A grant cannot split JSON, so the backend picks those sentences out of a Version's `plan` and the stored `readiness` itself.
- **Why a Draft was made is not shown,** since only `engine_input` says it, which no login of the console reads.

### Owner choices

- Health data opens for one operator and one Athlete, for 15 minutes, only with a reason and a ticket number, so that data stays out of sight of support unless there is a reason, and each look is limited and recorded: `console.health_closes_at` and `audit_lines_health_ticket`.
- The operator can close it earlier, with one press: `closeHealthData`.

## Adding a look or an action

1. Add its name to `AUDIT_ACTIONS`, and its words to `ACTION_WORDS` in the console, which fails to type-check until you do.
2. Take `operator` and `why` as the first arguments of the method on `ConsoleBackend`.
3. Call `recordAudit` first in the transaction that reads or changes the Athlete, which `lookAt` in `look.ts` does for a look.

The line goes in the transaction of the change it records, so an action done under another role than `trainwise_console` needs that role allowed to add a line, in the same change.
