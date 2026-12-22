# The audit log

Every time someone at TrainWise looks at an athlete's data in the [support console](../../../console/README.md), a line records who looked, when, at whom, what they opened and why, and nobody can change it afterwards.
The console is only acceptable because it is accountable: before it, support meant the owner's database account, which sees everything and records nothing.

It is not a bounded context, since it holds no part of an athlete's training; it is the record of what operators did, in a Postgres schema of its own, `console`.

## An Audit Line

| Column          | What it holds                                                                    |
| --------------- | -------------------------------------------------------------------------------- |
| `id`, `at`      | Its number and its time, both given by the database, so no line can be backdated |
| `operator`      | The email Access verified                                                        |
| `athlete_id`    | Who it is about, or null for a search that found no one                          |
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
  `trainwise_console` may add a line and read them all, `trainwise_console_health` may add only that it read what is open, and neither holds `UPDATE`, `DELETE` or `TRUNCATE`.
  A line names the Athlete the same transaction looks at, or no one, so it cannot be about somebody else.
  The database's owner can still change anything, as with every table.
- **No reason nobody gave.**
  Every look takes its reason as an argument with no default, and the console asks for it with nothing chosen.
- **An erased Athlete's lines stay and point to no one.**
  The erasing transaction moves all their lines to one random ID, so the log can still say that the same person was looked at twice, as [erasing an account](../erasure/README.md#the-audit-log) describes.

Reading the audit log itself writes no line, since it shows what operators did rather than an athlete's data.
Opening the Audit tab of one Athlete does, and each older page read there is another look, so another line.

## The checks

Most support questions come down to a handful of failures, so opening an Athlete answers four questions first, `checksOf` in `checks.ts`, each from what the context that owns it exports.

| Check                                | Passes when                                                                                                                    | Could not check when, beside a fault or a timeout                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `coach`: can the Coach answer?       | The Athlete has it on, and this month's spend is below the Spend Cap, counted as the Coach counts it                           | -                                                                                                |
| `activities`: are they all arriving? | Intervals.icu is connected, no Connection is lost and the Import finished                                                      | The Import is still running, or none ever ran, as for a Synthetic Athlete                        |
| `delivery`: is Delivery working?     | Intervals.icu is connected and works, so does Hevy if they connected it, and nothing sent to either failed or stopped half way | Nothing is on record as sent to one they connected, which may be right, as in a week of strength |
| `plan`: is the plan in order?        | A Season Plan is accepted and no Draft waits                                                                                   | -                                                                                                |

- **Never a guess.** A check that cannot be answered says "Could not check" and why, never pass or fail.
- **One cannot spoil another.** All run in the look's own transaction, so no read comes without its Audit Line, and Postgres refuses everything after a failed query.
  So each check has a savepoint, rolled back when it fails.
  They run one after another, so a stalled one holds the page up by about the second [each query may take](#what-is-guaranteed).
- **A fault is reported.** One that breaks is logged as `<name> check failed` and sent to Sentry; one that only took too long is not.
- **No line of their own.** They are part of opening the page, `opened_athlete`; anything read later, such as a tab, is another look.
- **Two are missing.** Whether the Athlete has access and whether their app is current wait until TrainWise stores a subscription and an app version.

## The Activities and Delivery tab

`openDeliveryTab` in `delivery.ts` answers where a missing run or a Workout that never reached the watch stopped.

- **It never disagrees with the checks.** Both list Connections and Deliveries through `shownConnectionsOf` and `shownDeliveriesOf` in `checks.ts`, and the second alone decides which Delivery is `wrong`.
  The tab reads later than the page, so it may be newer.
- **Nothing records when a Provider was last heard from.** A quiet night leaves no trace, so the tab says so, and shows when the newest Activity from each was first stored instead, under that name.
- **Each list holds at most 30 rows** and says when more exist; Deliveries that went wrong come first, so none is cut off.

## The health data gate

An athlete's health data is closed to every other page.
When a question cannot be answered without it, an operator opens one Athlete's for 15 minutes, with a reason and a ticket number, in `health.ts`.

- **The opening is an Audit Line.** `opened_health_data` names the operator and the Athlete, and the database gives its time, so there is no grant without its line, and nobody can lengthen, backdate or move one.
  Opening again is a new line with its own reason.
- **Two logins, and neither is enough alone.** `trainwise_console` writes the opening and can read no health data; `trainwise_console_health` reads what is open and cannot open anything.
- **The database refuses, not only the Worker.** Every policy of `trainwise_console_health` looks for an opening by this operator, of this Athlete, less than 15 minutes old by the database's own clock.
  The console's countdown only shows that time, and takes the data off the page at its end.
- **Each read adds a line of its own,** `read_health_data`, with the opening's reason and ticket.
  The opening says it was allowed; only a read says something was shown, and when.
- **A read the time runs out on answers nothing,** since the policies hide rows rather than fail, and half an answer would look like an Athlete with nothing wrong.
- **An erasure closes it.** The lines move to a random ID with the others, so nothing is open any more, and a read holds an erasure up no longer than any other look.
- **Judgements, not measurements.** It shows how ready they were and why, Check-in answers, illness, injury and surgery with their Restrictions, the Week's planned Training Load and the share done, and why each Proposal was made and what each Version gives up.
  A heart rate, an ID and the athlete's own words stay in the backend, so a reason carries only the values the engine's tables name.
- **Two columns hold more than is shown:** a Version's `plan` and the stored `readiness` are JSON, which a grant cannot split, so that login can read them whole while an opening lasts.
- **Why a Draft was made is not shown,** since only `engine_input` says it, and no login of the console reads that.
- **The ticket number is only checked to be a whole number above zero** until tickets exist.

## Adding a look or an action

1. Add its name to `AUDIT_ACTIONS`, and its words to `ACTION_WORDS` in the console, which fails to type-check until you do.
2. Take `operator` and `why` as the first arguments of the method on `ConsoleBackend`.
3. Call `recordAudit` first in the transaction that reads or changes the Athlete, which `lookAt` in `look.ts` does for a look.

The line goes in the transaction of the change it records, so an action done under another role than `trainwise_console` needs that role allowed to add a line, in the same change.
