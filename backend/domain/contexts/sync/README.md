# Sync

What lets an Athlete change things with no signal: the app saves each change on the phone at once, as a Command, and sends it later; this context takes each Command that arrives, hands it to the context that owns it, and remembers the answer.

A Command is one change the Athlete made, such as adding a Goal Event, named and shaped in [`@repo/contracts`](../../../../packages/contracts/README.md#commands).
The owning context accepts it, or refuses it with a reason the app shows, because a change made offline can break a rule by the time it arrives, such as two A-priority Goal Events on the same day.
Nothing here merges fields or lets the last write win: whatever has a rule decides through its handler.

The context is named for keeping the phone and TrainWise in step, the direction an Update does not cover; it does not run a Sync from a Provider, which is the providers context's work.

## How a Command is handled

`POST /v1/commands` takes up to 50 Commands, in the order the Athlete made them, and `handleCommands` takes them one at a time:

1. It opens a transaction as the signed-in Athlete, under row-level security like every other route.
2. It claims the Command's ID in the ledger, `sync.handled_commands`.
   An ID the ledger already holds for this Athlete gets the answer it got before, and nothing else happens.
   A second request with the same Command at the same moment waits on the ledger's key until the first commits, then gets its answer.
3. It refuses a name the API has no handler for, `unknown command`, and a payload that does not fit the name's shape, `invalid payload`.
4. It runs the owning context's handler inside a savepoint.
   A refusal rolls back whatever the handler wrote, and a record the handler adds whose ID is already taken, even by another Athlete, becomes the refusal `already exists` rather than an error or a silent skip.
   The answer is the same words whether the ID is the Athlete's own or another's, and says nothing about who holds it.
   It still tells the sender that the ID exists, which is safe only because every such ID is a UUIDv7 made on a phone, with 74 random bits, so nobody can guess another Athlete's; that is reasoning, not a measurement.
5. It writes the answer to the ledger, and commits the ledger entry and the context's change together.

A Command that throws, rather than refusing, rolls back alone and stops the batch: the API answers the Commands before it and leaves the rest unanswered.
The phone sends those again later, in the same order, so a later change never lands before an earlier one.

The ledger is per Athlete, so one Athlete's Command ID never answers for another's, and the API may claim, read and answer an entry but never forget or rename one.
It keeps every entry for now; a phone can wait weeks offline, so how long an ID must be remembered is decided once the table grows.

## Adding a Command

For #23, #24 and every context after them.
Take `addGoalEvent`, owned by `planning`:

1. **The shape**, in `packages/contracts/src/commands.ts`: add the name and its payload's Zod schema to `COMMAND_PAYLOADS`.
   A payload carries the IDs of the records it makes, each a UUIDv7 made on the phone, so a Command sent again makes nothing twice.
   Once shipped, a payload only gains optional fields, since an outbox can hold a Command made by an older build.

   ```ts
   addGoalEvent: z.object({ id: z.uuid(), name: z.string().min(1), on: z.iso.date(), priority: z.enum(['A', 'B', 'C']) }),
   ```

2. **The handler**, in the owning context, such as `planning/app/add-goal-event.ts`, typed with `CommandHandler` from this context's `index.ts`.
   It gets an `AthleteScope` whose transaction is the Command's, the parsed payload, and the Command's ID and when it was made on the phone.
   It writes only its own context's tables, and answers `ACCEPTED` or `refused(reason, message)`: the reason a stable string for code, such as `goal event in the past`, the message one sentence for the Athlete.
   It throws only for a fault, never for a broken rule, since a throw stops the batch and is retried.

   ```ts
   export const addGoalEvent: CommandHandler<'addGoalEvent', AthleteScope> = async (athlete, payload) => {
     if (clashes(...)) return refused('a priority taken', 'You already have an A-priority Goal Event that day.')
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

5. **The tests.** Every rule and refusal is a unit test of the handler, through its port with an in-memory adapter.
   One integration test sends the Command through `POST /v1/commands` and sees it accepted, and one sees it refused, as [Testing](../../../README.md#what-becomes-an-integration-test) asks.
   The ledger, ordering and sending twice are covered once, here, with `noop`.

6. **The app**, as [`mobile/README.md`](../../../../mobile/README.md#sending-changes) shows: write the change to the phone's own tables and add the Command to the outbox in one transaction.

## Specifics

- **`noop`.** The one Command this context owns: it records a `noop` outbox message, then accepts, refuses or throws as its payload asks, so the tests can try every path.
  Only the local API has its handler; anywhere else it is refused as `unknown command`, as `/v1/noop` answers 404.
- **Tables.** `sync.handled_commands`, in the context's own `sync` schema, keyed by Athlete and Command ID, with the name, the answer and when it was handled.
  Its access is in `0014_sync_access.sql`, and `domain/db/roles.integration.spec.ts` fails if the API gains more on it.
- **Entry points.** `index.ts` exports `handleCommands`, `syncCommands`, and the types and helpers a handler needs: `CommandHandler`, `CommandHandlers`, `CommandOutcome`, `ACCEPTED` and `refused`.
- **Tests.** `app/handle-commands.spec.ts` covers order, stopping at a failure, answering twice the same, and both refusals with an in-memory ledger; `tests/scenarios/commands.integration.spec.ts` covers what needs Postgres and the Worker.
