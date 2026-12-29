# Support

An athlete who needs help writes to `support@trainwise.dev`, and the email becomes a Ticket the owner reads in the [support console](../../../console/README.md), beside what TrainWise knows of that Athlete.
Without it, support would live in a mailbox that no erasure reaches and no audit log sees.

It is not a bounded context, since it holds no part of an athlete's training; it has a Postgres schema of its own, `support`, with the Tickets, their emails and the replies.

## How an email becomes a Ticket

Cloudflare Email Routing hands each email to the support Worker, `workers/support`, which has no address on the internet.

1. **It is read as text.**
   `readMail` in `mail.ts` keeps the subject and the plain text, or the words of an HTML email without its markup, so nothing in one is ever run, loaded or shown as a page.
   Of an attachment only the count is kept.
2. **The sender is looked up.**
   Clerk is asked whose confirmed address it is, as the console's search does.
   An address on no account opens a Ticket all the same, and so does one Clerk gives no answer for; a nightly run at 03:00 UTC, `matchAgain`, asks again for each Ticket that has no Athlete.
3. **It joins a Ticket or opens one.**
   An answer joins the Ticket that holds the email it names, only when both come from the same sender.
   It opens a closed Ticket again, unless a machine sent it, such as an out-of-office reply.

No answer is sent by itself, so TrainWise never answers another machine.

## What TrainWise sends

Both emails go from `support@trainwise.dev`, the one address the binding `EMAIL` allows, through Cloudflare's Email Sending, and only once an operator confirms them.

- **A reply** to a Ticket's newest email, written in the console as plain text.
  `replyToTicket` in `replies.ts` stores it first, sends it, then notes what became of it.
  It names the emails before it, so it lands in the same thread, and an answer to it joins the Ticket.
  Once it is sent the Ticket waits on the Athlete, unless they wrote again since the email it answers, or the operator closed it.
  Nothing is sent while an email has come in that the page does not show; the page says so, and keeps the text.
- **Asking to connect again,** for an Athlete who lost a Connection.
  `askToConnectAgain` in [`connect-again.ts`](../console/connect-again.ts) finds what was lost, and the console API asks Clerk for the account's primary address, if it is confirmed.
  The email links to `trainwise.dev/connect-again`, whose button opens the app's Connections screen, since many mail apps open no app link.

Until [the owner has set the domain up for sending](../../first_deploy.md#8j-support-email-email-routing-and-email-sending), each send is refused and the console says so.

## What is guaranteed

`tests/scenarios/support-tickets.integration.spec.ts` holds these rules, unless another file is named:

- **An email never changes or reveals an account.**
  A Ticket's Athlete says whose address was on it, never who wrote it, and the console says so where it shows the Athlete.
- **No email is lost in silence.**
  One that cannot be stored now, or comes when too many did, is refused for the moment, so the sender's mail server tries again; one that never can be, being too large or unreadable, goes back to its sender with the reason.
- **One delivered twice is kept once.**
- **A reply is sent once.**
  The page makes its ID, so a second press finds the first one's.
  Only one that surely failed can be sent again at once; one Cloudflare gave no clear answer for can be after a minute, and the console first says it may arrive twice.
- **A reply's text outlives a failed send,** since it is stored before it is sent.
- **The email to connect again shows no one's address and carries no token.**
  Its link is the same for everyone, and the console gets back only what became of it.
  It goes to no Synthetic or erased Athlete, only where a Connection is lost, and not again within a minute.
- **An operator reads a Ticket's words, and its replies, only under an [Audit Line](../console/README.md).**
  `trainwise_console_tickets`, a login that reads Tickets and nothing else, gets a Ticket's emails only in the transaction that wrote the line for it.
  The list shows a number, times, a state and whether an Athlete was found, never an address or a subject.
- **An Athlete's [Data Copy](../data-copy/README.md) holds only confirmed email from their own addresses,** with their Tickets and the replies sent to it.
- **The support Worker cannot read back what it stored.**
  Its login, `trainwise_support`, adds emails and finds the Ticket one answers, but reads no subject and no text.
  `domain/db/roles.integration.spec.ts` lists the columns of both logins.
- **What someone wrote is never logged,** nor their address.
  The Worker sends Grafana its own log lines only, without invocation logs or traces.
- **Confirmed mail from an address that already has a Ticket comes in however much others send,** up to a limit of its own for each address.
- **Deleting an account in the app takes its Tickets,** also those from its confirmed addresses that were never matched.
  [What is kept](../erasure/README.md#what-is-kept) lists the Tickets that stay, and until when.

## Trying it locally

`pnpm env:start backend console` runs the Worker, and a `POST` to it stands in for Email Routing:

```bash
curl "<support url>/cdn-cgi/local/email?from=sam@example.com&to=support@trainwise.dev" --data-binary @- <<'EMAIL'
From: Sam <sam@example.com>
To: support@trainwise.dev
Subject: My rides stopped coming in
Message-ID: <first@example.com>

They stopped on Sunday.
EMAIL
```

`pnpm env:info --json` lists its URL as `support`.
The fake keeps each email it would have sent: `GET /_fake/email/sent` on [the fakes' address](../../README.md#outside-services) lists them, and `POST /_fake/email/fail` with `{"code": "E_SENDER_DOMAIN_NOT_AVAILABLE"}` fails the next as a domain that is not set up.
To match it to an Athlete, give that Athlete's User the address first, through [the fake Clerk](../../README.md#outside-services).

## Limits

| What                                                                 | Limit             | Held by              |
| -------------------------------------------------------------------- | ----------------- | -------------------- |
| How long a closed Ticket is kept                                     | 12 months         | `KEEP_CLOSED_MONTHS` |
| How long an open Ticket with no Athlete is kept after its last email | 12 months         | `KEEP_CLOSED_MONTHS` |
| The largest email taken, with its attachments                        | 10 MiB            | `MOST_BYTES`         |
| How much of an email's text is kept                                  | 20,000 characters | `MOST_TEXT`          |
| Emails taken in an hour from one address                             | 20                | `MOST_AN_HOUR`       |
| Emails in one Ticket, after which the next answer opens a new one    | 100               | `MOST_MESSAGES`      |

## Owner choices

- A closed Ticket is deleted 12 months after it was closed, since it holds the athlete's address and their own words (`KEEP_CLOSED_MONTHS`).
  One that is still open and has no Athlete is deleted 12 months after its last email.
