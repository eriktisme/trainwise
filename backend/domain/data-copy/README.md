# The Data Copy

An Athlete can take everything TrainWise keeps about them as one JSON file, from Export your data in the app's account menu.
Their data is theirs: the GDPR gives everyone a right to a copy of it, and to take it elsewhere in a form a machine can read.

It is not the [Export](../../../GLOSSARY.md), which tells the training story of some Weeks in a shape scripts can count on.
The Data Copy holds the rows as TrainWise keeps them, so it leaves nothing out to read more easily.

The app's side is in [`mobile/src/data-copy`](../../../mobile/src/data-copy/README.md).

## How it works

`GET /v1/me/data` answers one JSON document: the Athlete's email addresses, which only Clerk keeps, then each context with its tables, each a list of rows, with the fields named as the code names them.

- **It reads as the Athlete**, under the row-level security of any request, so it can hold nobody else's rows.
  Test: `holds every row of the Athlete from every context, their email, no key, and nothing of another Athlete`.
- **Of support email it holds only what is surely theirs**: confirmed email from an address that Clerk says is theirs at that moment, never one the phone names, and the replies sent to it.
  A reply that may not have arrived says so, and one that could not be sent is left out.
  The file says beside the Tickets what is missing.
  Test: `shows an Athlete only confirmed email from an address named, the replies sent to it and the audit lines about them, and an everyday request none`, in `domain/db/roles.integration.spec.ts`.
- **It says when an operator looked**: each [Audit Line](../console/README.md) about the Athlete in plain words, without who it was.
- **Support email and Audit Lines are read as `trainwise_copy`**, a role taken for each read alone and then given back, which no everyday request holds.
  Test: `gives the role back after each read of a Data Copy`, in `domain/db/roles.integration.spec.ts`.
- **It is sent as it is read.** A history of years is too much for a Worker's memory, so it goes in parts, each read once the phone took the one before, in a transaction of its own.
  So a slow phone holds no transaction open and keeps no erasure waiting, and a change made meanwhile may be in one table and not yet in another.
- **A whole one ends with `DATA_COPY_END`.** A fault after the first part can only break the answer off, so the app shares only a file with that ending.
  Test: `breaks the answer off when a part cannot be read, so the phone never takes it for a whole one`.
- **It is kept nowhere.** The answer is never cached, and the logs and Sentry say only that one failed and why.
- **It is made for the API's login.** `dataCopy` takes the way to run a transaction and the addresses, but only `trainwise_worker` may take `trainwise_copy`, and giving it back with `set local role none` drops any role the caller took.

## Adding a table

A table with an Athlete's rows joins its context's copier in the same change as its eraser, with `copied(table)`, which takes every column.
A key or a token is left out with `leaveOut`.
What is left out, table or column, is named with its reason in `data-copy.spec.ts`.
Tests: `holds every table of the app, or leaves it out for a reason` and `holds no column named as a key or a token is`.

A table or field that changes its name or meaning raises `DATA_COPY_VERSION`.
