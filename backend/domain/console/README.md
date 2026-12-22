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
- **No line is changed.**
  `trainwise_console` may add a line and read them all, and holds no `UPDATE`, `DELETE` or `TRUNCATE`.
  A line names the Athlete the same transaction looks at, or no one, so it cannot be about somebody else.
  The database's owner can still change anything, as with every table.
- **No reason nobody gave.**
  Every look takes its reason as an argument with no default, and the console asks for it with nothing chosen.
- **An erased Athlete's lines stay and point to no one.**
  The erasing transaction moves all their lines to one random ID, so the log can still say that the same person was looked at twice, as [erasing an account](../erasure/README.md#the-audit-log) describes.

Reading the audit log itself writes no line, since it shows what operators did rather than an athlete's data.
Opening the Audit tab of one Athlete does, and each older page read there is another look, so another line.

## Adding a look or an action

1. Add its name to `AUDIT_ACTIONS`, and its words to `ACTION_WORDS` in the console, which fails to type-check until you do.
2. Take `operator` and `why` as the first arguments of the method on `ConsoleBackend`.
3. Call `recordAudit` first in the transaction that reads or changes the Athlete.

The line goes in the transaction of the change it records, so an action done under another role than `trainwise_console` needs that role allowed to add a line, in the same change.
