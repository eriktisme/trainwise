# Sync

What lets an Athlete change things with no signal: the app saves each change on the phone at once, as a Command, and sends it later; this context takes each Command that arrives, hands it to the context that owns it, and remembers the answer.

A Command is one change the Athlete made, such as adding a Goal Event, named and shaped in [`@repo/contracts`](../../../../packages/contracts/README.md#commands).
The owning context accepts it, or refuses it with a reason the app shows, because a change made offline can break a rule by the time it arrives, such as a Goal Event whose date has passed by the time the Command arrives.
With two phones, a late change never overwrites a newer one from the other, as [Two phones](#two-phones) describes; every other rule is the handler's.
Some Commands answer what TrainWise offered rather than make a record, such as `approveSeasonPlan` or `approveProposal`: the phone shows the answer at once, and what TrainWise made of it, such as the next Version of the Season Plan, arrives with the next Update.

The context is named for keeping the phone and TrainWise in step, the direction an Update does not cover; it does not run a Sync from a Provider, which is the providers context's work.

## How a Command is handled

`POST /v1/commands` takes up to 50 Commands, in the order the Athlete made them, and `handleCommands` takes them one at a time:

1. It opens a transaction as the signed-in Athlete, under row-level security like every other route.
2. It refuses a name the API has no handler for, `unknown command`, without remembering it, so the same Command is handled once a later deploy knows the name.
   That is why the API deploys before an app that sends a new Command.
3. It claims the Command's ID in the ledger, `sync.handled_commands`.
   An ID the ledger already holds for this Athlete gets the answer it got before, and nothing else happens, even if the name or payload now differ.
   A second request with the same Command at the same moment waits on the ledger's key until the first commits, then gets its answer.
   It then refuses a payload that does not fit the name's shape, `invalid payload`.
4. It runs the owning context's handler inside a savepoint.
   A refusal rolls back whatever the handler wrote, unless the handler set `keepsWrites`, as when it refuses a Draft and offers a new one in its place.
   A record the handler adds whose ID is already taken, even by another Athlete, becomes the refusal `already exists` rather than an error or a silent skip.
   The answer is the same words whether the ID is the Athlete's own or another's, and says nothing about who holds it.
   It still tells the sender that the ID exists, which is safe only because every such ID is a UUIDv7 made on a phone, with 74 random bits, so nobody can guess another Athlete's; that is reasoning, not a measurement.
   It holds only while IDs never leave their owner: shared links or a coach's view would show IDs to someone else, and then this answer needs rethinking.
   Only a taken primary key is `already exists`; another unique value taken, a malformed value or a broken check becomes `cannot be saved`, with one generic sentence and never the database's own words, since sending it again cannot help.
5. It writes the answer to the ledger, and commits the ledger entry and the context's change together.
   A refusal made with `refusedForNow`, such as `too many drafts` once the Athlete's budget of Drafts is spent, is the one exception: it rolls the claim back with the transaction, as `unknown command` is never claimed, so the same Command sent again later can still be accepted, and the batch carries on.

A Command that throws for any other reason, such as a lost connection, rolls back alone and stops the batch: the API answers the Commands before it and leaves the rest unanswered.
The phone sends those again later, in the same order, so a later change never lands before an earlier one.

The ledger is per Athlete, so one Athlete's Command ID never answers for another's, and the API may claim, read and answer an entry but never forget or rename one.
It keeps every entry for now; a phone can wait weeks offline, so how long an ID must be remembered is decided once the table grows.
Trimming it must wait until no context deletes a row a repeated Command could bring back, since a removed Goal Event is deleted and only its ledger entry stops a repeated add from making it again.
Erasing an account forgets every entry of that Athlete, through `syncEraser`, as [erasing an account](../../erasure/README.md) describes.

## Two phones

One phone sends its Commands in the order they were made, but an Athlete with two can send an older change after a newer one.
So each Command says in `domain/order.ts` what it changes, by its parts, and **the newest change of each part wins, whatever order they arrive in**.
A Command that only adds, or that its own handler already refuses once the plan moved past it, says so there instead; type-check fails until a new one says which.

- **Newest by when the Athlete made it**, put right by how far the phone's clock was off when it sent it, and never after it arrived, so no clock can put a change ahead of one still to come.
  Test: `are not locked out by one whose clock is a day ahead`.
- **The time was chosen over the version of the record the phone last saw**, which would turn away a newer change only because its phone had not yet heard of the older one, and which older apps do not send.
- **A phone's own changes are never late**, whatever its clock did in between; a phone is told by its Clerk session.
  Test: `keep every change of one phone in its own order, even when its clock is set back in between`.
- **A late change is accepted and changes nothing**, since nothing failed: the next Update shows both phones the newer one.
- **A whole record is one part**, so of two fields of one Goal Event changed on two phones the newer change keeps both its own.
  Each Coach Setting and each day's value of a Wellness measure is a part of its own, so both phones keep theirs.
- **A report of pain or a limit is never dropped.** A late "it hurt" still reaches the pain rule, and a late change to an illness, injury or surgery stays beside the newer one when it asks for more rest.
  Tests: `passes on the pain of a late "it hurt", and keeps only the newer answer` and `keeps a stricter injury one phone reported beside what the other made of it later`.
- **What one phone removed and the other changed**: the newer of the two wins, except that a Goal Event already deleted stays deleted and the change is refused.

`sync.latest_changes` holds when each part was last changed and on which phone, never what was changed.
A handler that changes a part its payload does not name, as a Proposal that raises Availability does, names it in `also`.

## Adding a Command

For #23, #24 and every context after them.
Take `addGoalEvent`, owned by `planning`:

1. **The shape**, in `packages/contracts/src/commands.ts`: add the name and its payload's Zod schema to `COMMAND_PAYLOADS`.
   A payload carries the IDs of the records it makes, each a UUIDv7 made on the phone, so a Command sent again makes nothing twice.
   Once shipped, a payload only gains optional fields, since an outbox can hold a Command made by an older build.

   ```ts
   addGoalEvent: z.object({ id: z.uuid(), name: z.string().min(1), on: z.iso.date(), priority: z.enum(['A', 'B', 'C']) }),
   ```

2. **The handler**, in the owning context, such as `planning/index.ts`, typed with `CommandHandler` from this context's `index.ts`.
   It gets an `AthleteScope` whose transaction is the Command's, the parsed payload, and the Command's ID and when it was made on the phone.
   That `createdAt` is the phone's clock, so a handler clamps it before any rule uses it; planning keeps it to at most 90 days back and never ahead of the server.
   It writes only its own context's tables, and answers `ACCEPTED` or `refused(reason, message)`: the reason a stable string for code, such as `goal event in the past`, the message one sentence for the Athlete.
   It throws only for a fault, never for a broken rule, since a throw stops the batch and is retried.

   ```ts
   export const addGoalEvent: CommandHandler<
     'addGoalEvent',
     AthleteScope
   > = async (athlete, payload) => {
     if (payload.on < today())
       return refused(
         'goal event in the past',
         'That date has passed, so this Goal Event was not added.'
       )
     await postgresGoalEvents(athlete).add(payload)
     return ACCEPTED
   }
   ```

3. **The export**, from the owning context's `index.ts`, as one object of its handlers:

   ```ts
   export const planningCommands = {
     addGoalEvent,
   } satisfies CommandHandlers<AthleteScope>
   ```

4. **The registry**, in `workers/api/src/commands.ts`: spread that object into `COMMAND_HANDLERS`.
   Type-check fails until every name in `COMMAND_PAYLOADS` has a handler there.

5. **The order**, in `domain/order.ts`: what a late one from another phone does.

6. **The tests.** Every rule and refusal is a unit test of the handler, through its port with an in-memory adapter.
   One integration test sends the Command through `POST /v1/commands` and sees it accepted, and one sees it refused, as [Testing](../../../README.md#what-becomes-an-integration-test) asks.
   The ledger, ordering and sending twice are covered once, here, with `noop`.

7. **The app**, as [`mobile/README.md`](../../../../mobile/README.md#adding-a-command-to-the-app) shows: an apply that makes the same change to the phone's own tables, and `saveChange` on the screen.

## Specifics

- **`noop`.** The one Command this context owns: it records a `noop` outbox message, then accepts, refuses or throws as its payload asks, so the tests can try every path.
  Only the local API has its handler; anywhere else it is refused as `unknown command`, as `/v1/noop` answers 404.
- **Tables.** `sync.handled_commands`, in the context's own `sync` schema, keyed by Athlete and Command ID, with the name, the answer and when it was handled.
  Its access is in the `sync_access` migration, and `domain/db/roles.integration.spec.ts` fails if the API gains more on it.
  `sync.latest_changes`, keyed by Athlete and part, is described under [Two phones](#two-phones), with its access in `latest_changes_access`.
- **Entry points.** `index.ts` exports `handleCommands`, `syncCommands`, and the types and helpers a handler needs: `CommandHandler`, `CommandHandlers`, `CommandOutcome`, `ACCEPTED` and `refused`.
- **Tests.** `app/handle-commands.spec.ts` covers order, stopping at a failure, answering twice the same, and both refusals with an in-memory ledger; `adapters/postgres.integration.spec.ts` covers how database errors become answers, and `tests/scenarios/commands.integration.spec.ts` what needs the Worker.
