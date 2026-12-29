# Erasing an account

An Athlete can ask for everything TrainWise keeps about them to be erased, from Delete my account in the app's account menu.
When their User is deleted at Clerk instead, such as by the owner in Clerk's dashboard, TrainWise erases the same, as [a User deleted at Clerk](#a-user-deleted-at-clerk) describes.
Illness, injury and surgery are health data, and what someone trains for and how they train says a lot about them, so erasing deletes all but [what is kept](#what-is-kept).

The app's side is in [`mobile/README.md`](../../../mobile/README.md#deleting-an-account).

## Where to start

| To change                                   | Start at                                        |
| ------------------------------------------- | ----------------------------------------------- |
| The order of the steps                      | `erase.ts`                                      |
| What each step calls, and every eraser      | `index.ts`                                      |
| What the API answers, and the Clerk webhook | `workers/api/src/account.ts`                    |
| Ending the Intervals.icu connection later   | `domain/contexts/providers/app/revoke-later.ts` |
| Which tables may keep a row, and why        | `KEPT` in `erasure.integration.spec.ts`         |

## How it works

`DELETE /v1/me` answers once nothing is left.
Each step done twice changes nothing, so the same request, sent again, finishes it.

1. **The Athlete.** The API looks up the signed-in User's Athlete, and never makes one, so a retry after the rows are gone goes straight to Clerk.
   A Synthetic Athlete is refused: its training is made up and seeded for demos, and erasing one would only make the seed make it again.
2. **The token.** The jobs Worker deletes TrainWise's events still to come from the Athlete's Intervals.icu calendar, then revokes their token there, through the same request budget every Import and Sync asks, as [`providers`](../contexts/providers/README.md#erasing-an-account) describes.
   When it cannot do both at once, erasing goes on and [the connection there is ended later](#a-token-revoked-later), so an outage never holds back a deletion.
   A token that is refused or does not open can be used by nobody, so it stops nothing.
   Hevy's API cannot revoke a token, so the routines TrainWise made there are renamed and emptied, best effort, and the Athlete removes TrainWise in Hevy.
3. **The product events.** The jobs Worker deletes the PostHog person named by the User's Clerk ID, with every event the app sent.
   Test: `deletes no row while PostHog cannot delete the person, so a retry still knows whose events to delete`.
4. **The Coach's batches.** The jobs Worker deletes at Anthropic each [Message Batch the Coach sent](../contexts/coaching/README.md#when-the-coach-acts-on-its-own) that is still recorded, since Anthropic keeps a batch for 29 days.
   One still running is cancelled first, and deleted by the retry.
   A send with no batch recorded yet is kept as a lost send, which names no one, and the hourly sweep deletes any batch it made, once that batch ended.
   Test: `waits on no send still on its way, and the hourly sweep deletes the batch it made`.
5. **The rows.** One transaction, acting for the Athlete and only if they are still the User's the API named, keeps a token still to revoke, runs every context's eraser and remembers the erased User.
   It also deletes unmatched [support Tickets](../support/README.md) from the User's confirmed addresses, asked of Clerk first.
   A batch recorded since step 4 makes it delete nothing, so the retry deletes that batch first.
6. **The RevenueCat customer.** The same transaction ends by blocking the Athlete's ID at RevenueCat, which deletes the customer for good, and rolls back when that fails, so an Athlete who keeps their account keeps their subscription.
   Test: `keeps every row while RevenueCat is unavailable or refuses, so the Athlete can keep their account`.
7. **The User.** The API checks the User has no Athlete left, since deleting them at Clerk cannot be undone, then deletes the User at Clerk, which signs them out everywhere and stops them signing in again.

When PostHog, Anthropic, RevenueCat or Clerk is out of reach, busy or failing, the API answers 503 with a `Retry-After`, and the app asks the Athlete to try again.
When one of them refuses TrainWise itself, such as for a revoked key, no retry helps until someone fixes it, so it is reported to Sentry with its status and no ID.
For Anthropic and Clerk the Athlete still gets the 503, and the log says `erasure failed`; for PostHog and RevenueCat the API answers 500.
Test: `reports a Clerk refusal, which no retry fixes, naming no one, and still asks the Athlete to try again`.

## A User deleted at Clerk

A User can also be deleted at Clerk itself.
Clerk then sends a `user.deleted` webhook, through Svix, to `POST /webhooks/clerk`, which `workers/api/src/edge.ts` serves without a session.

1. **The signature.** `clerkWebhookOf` checks the webhook's Svix signature with `CLERK_WEBHOOK_SIGNING_SECRET`, and refuses with 401 one that does not match, has none, or was signed more than five minutes from now, so a captured webhook cannot be sent again later.
   A missing secret, or one not shaped as Clerk's `whsec_` secrets are, answers 500, logs `webhook failed` and reports `ClerkWebhookSecretMalformed` to Sentry, so it is not mistaken for a bad signature; Svix keeps trying until it is fixed.
   `session.created` adds a sign-in to [the account's history](../contexts/athletes/README.md#account-history), and any other does nothing.
2. **The ask.** In one transaction, the API finds the User's Athlete, without making one, and records an `erase account` message for it, named after the Athlete, so a second delivery records nothing new, and answers 200.
   A User with no Athlete, such as one already erased through Delete my account, answers 200 and logs `erasure skipped`.
   A Synthetic Athlete's User answers 200 and records nothing, as `DELETE /v1/me` refuses to erase one.
3. **The erasure.** The jobs Worker takes steps 2 to 6 above for that Athlete, and skips step 7, since Clerk has already deleted the User.
   While PostHog or RevenueCat is unavailable, or a batch of the Coach's is still being cancelled, it throws `RetryLater`, so the queue tries again, waiting longer each time, as [When a message keeps failing](../../README.md#when-a-message-keeps-failing) describes; the erasure deletes the message with the Athlete's other rows.
   When PostHog, Anthropic or RevenueCat refuses TrainWise itself, such as for a revoked key, fix what it refused, then send the message again, as [When a message keeps failing](../../README.md#when-a-message-keeps-failing) says.

## A token revoked later

When the connection at Intervals.icu could not be ended at once, `providers.revocations` keeps what ending it needs: the token, the Intervals.icu account's ID, and the date and external ID of each TrainWise event still to come.
It holds no training, no email and no Clerk ID, and all of it is sealed with `PROVIDER_TOKEN_KEY` under a random ID.

- **The hourly run ends it** through the same budget: it deletes the events, revokes the token, then deletes the row.
  Only a success, or a 401 for a token Intervals.icu no longer knows, counts as revoked; from the third run on, the token is revoked even while its events cannot be deleted.
  Tests: `leaves the token to revoke later when Intervals.icu answers %i` and `tries its events in three runs, then revokes without them`.
- **It is kept for 30 days at most**, whatever else fails, then reported to Sentry as `RevocationGivenUp`; one that does not open is reported as `RevocationUnopenable` and kept until then.
  Test: `keeps a token that does not open, and forgets it after 30 days, reporting both naming no one`.
- **No other Connection is ever ended.** While another Athlete is connected to the same account, nothing is revoked, and nobody connects while a revocation is under way.
  Test: `leaves the new connection alone when the same Intervals.icu account signed up again`.
- **Only `trainwise_revoker` reads it**, a role only the jobs Worker's login takes.
  Test: `reads and forgets kept tokens only, which no other role reads`.

## What is guaranteed

- **Nothing is left behind by work already running.** Every transaction that acts for a User, every request and every job through `asRealAthlete`, shares that User's advisory lock from its first statement, and the erasing transaction holds it alone.
  So erasing waits for each one already running, and each one after sees the rows gone.
  Test: `waits for the page being fetched, and leaves none of its Activities behind`.
- **No request makes the User a new Athlete.** signIn refuses a User in `athletes.erased_users` with 401, which the app treats as signed out.
  Tests: `finishes at Clerk on a retry once the rows are already gone, and no request meanwhile makes the Athlete again` and `is forgotten a day after erasing, and remembered until then`.

## Each context's eraser

An eraser names every table a context keeps an Athlete's rows in, and deletes them.

- **A new table joins its context's eraser in the same change**, usually by `eraserOf`, or `KEPT` in `erasure.integration.spec.ts` with the reason it holds nothing about a person.
  Tests: `names every table in the app schemas in an eraser, or keeps it for a reason` and `may delete from every table an eraser names, through a policy of its own`.
- **A new context adds its eraser to `ERASERS`**, after `providersEraser` and before the last two.
  The first makes erasing wait for an Import's page before its Activities are deleted, even without the lock, and the last two move the audit log and delete the row every policy finds the Athlete through.

## The audit log

What an operator did stays on record after the Athlete is gone, as the [audit log](../console/README.md) promises, but no longer names them.
The erasing transaction gives all their lines one new random ID and marks them `erased`.

- **A failed erasure changes nothing.** The lines move back with everything else in the transaction, and the retry moves them to another.
- **No line written meanwhile keeps the real ID.** An operator's look shares the User's lock, as every transaction for them does.
  Test: `waits for a look already open, so its line cannot keep the real ID, and lets none start after`.

## The role

Everything is deleted as `trainwise_erasure`, so a wrong filter still reaches only the Athlete being erased.

- **It deletes, and reads no more than the column each delete is filtered by**, on every table an eraser names, through policies that hold it to the Athlete whose User the transaction names.
- **It changes only the audit log**, moving that Athlete's own lines to an ID that is not theirs, marked erased.
- **It adds only two things**: a token to revoke later, which it cannot read back, and the transaction's own User to `athletes.erased_users`.
- **Two runs take it too**, across Athletes: the nightly one to forget an erased User after a day, account history after 90 and [an old Ticket](../support/README.md#limits) after 12 months, the hourly one to forget a lost send.
- **Only the jobs Worker's login may take it**, and does not inherit it, so a transaction holds it only by asking.

Tests: `only deletes, and moves audit lines off the Athlete, reading no more than the column each delete is filtered by`, and the one after it for its policies.

## What is kept

`KEPT` in `erasure.integration.spec.ts` gives every table that may keep a row, and why.

- **Their Clerk ID**, in `athletes.erased_users`, until the first nightly run more than a day later.
- **For 30 days at most, [a token revoked later](#a-token-revoked-later).** Until it is revoked, Intervals.icu still lists TrainWise.
- **At Anthropic, a batch a send whose answer was lost made**, until the first hourly sweep after it ended: under a day for most, and at most about 25 hours.
  Until then `coaching.lost_sends` keeps that send's custom ID and time, which name no one.
- **Their Intervals.icu calendar.** Planned Workouts and races of days that may already be past stay, as the Athlete's own record.
- **At RevenueCat, their Athlete's ID**, on its block list; the customer goes a little later, since RevenueCat queues deletions.
- **Their Hevy account.** The two routines stay, renamed `TrainWise: disconnected` and emptied when Hevy answers, with the workouts the Athlete logged, which were always theirs.
  Hevy lists TrainWise among their connected apps until they remove it.
- **Messages in flight.** One already in Cloudflare's queue still arrives, carrying the Athlete's ID and never their data, finds no Athlete and does nothing.
  The queue forgets it within its 4 days, and its handled record, which holds only a random ID, goes after 14.
- **A support Ticket no Athlete was found for, with its replies,** when the User was deleted at Clerk, which then names no address, or when the email came during the erasure or later.
  It goes after [12 months](../support/README.md#limits).
- **At Cloudflare, [support's email](../support/README.md):** its log's addresses and subjects for 31 days, an address that refused one for a week or longer, and sent emails for about seven days while Email preview is on.
- **Workflows.** A History Import's instance is named after the Athlete's ID and when they connected, and keeps them as its parameters, until Cloudflare's retention for Workflow instances removes it.

An erasure logs no ID, and [nothing logged holds a person's data](../../README.md#errors-and-sentry).

## Limits

The numbers an athlete notices, each changed only together with its constant.
The 30 days are as long as the GDPR gives to erase; the minute is a default.

| What                                                       | Limit    | Held by                                               |
| ---------------------------------------------------------- | -------- | ----------------------------------------------------- |
| How long TrainWise keeps trying to end the connection      | 30 days  | `KEEP_REVOCATION_DAYS`                                |
| How long before trying again, when a service names no time | A minute | `RETRY_AFTER_SECONDS` in `workers/api/src/account.ts` |

## Owner choices

- An erasure never waits for Intervals.icu: everything is deleted at once, and only what ends the connection there is kept for later, so an outage never holds back a deletion (`erases everything at once, and ends the connection there once Intervals.icu answers`).
- Their ID is blocked at RevenueCat rather than only deleted, so a phone still signed in cannot bring the record back (`deletes their customer at RevenueCat for good, and a later webhook brings nothing back`).
