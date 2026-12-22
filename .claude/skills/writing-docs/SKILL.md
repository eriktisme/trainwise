---
name: writing-docs
description: "TrainWise's voice, and the shape of each kind of doc in this repository - a README, an AGENTS.md and a design note - with a short good example of each and a before and after. Use when writing or rewriting any Markdown a person reads here. The rules themselves are in the root AGENTS.md under "How to change code" and "Writing docs"."
---

# Writing docs

Every doc here is read by someone who has not seen the code.
They want to know what the thing does for the people using TrainWise, why it exists, and then how it works, in that order.
The rules are in [`AGENTS.md`](../../../AGENTS.md) under "How to change code" and "Writing docs"; this skill holds the voice and the shape of each kind of doc.

Code comes before docs here.
Write in a doc only what no single name, type, test or comment can say.

## Voice

Plain, specific and willing to say what went wrong.
Write like a careful colleague explaining what they found.

1. **State the condition with the claim.**
   - Not: "Sync is fast."
   - Write: "A logged set reaches the server within one request once the phone is back online."
2. **Separate what was measured from what was reasoned.**
   - Not: "Hyperdrive keeps queries fast."
   - Write: "We expect Hyperdrive to save the connection set-up on each request, but nothing here has measured it."
3. **Name what breaks.**
   - Not: "This approach has some edge cases."
   - Write: "If two phones edit the same set offline, the later write wins and the earlier one is lost."
4. **Say when not to use it.**
   - Not: "Use the outbox for every write."
   - Write: "A setting that only matters online, such as a notification preference, can skip the outbox."

**Words to avoid:** blazing, seamless, robust, battle-tested, world-class and simply.
Each one asks the reader to take your word for it.

## Before you write

- Read the code the doc describes.
  A claim the code no longer backs is a bug: fix it or drop it.
- Find what already says it, and link to it rather than explaining it twice.
- Keep every number, how to reproduce it, and every "reasoned" label.

## README

What it does for the people using TrainWise and why it exists, how to run and test it, then the rules that span files, each with its reason and the test that holds it, and the owner's choices.
It never says what a file or function does: the code does, and the copy rots the moment code moves.
A short table of where to start is enough of a map.

```markdown
# Backend

The API the TrainWise app talks to, and the database behind it.

It runs on Cloudflare Workers in front of Postgres on Neon, so a request is answered close to the person who sent it.

## Running it

From the repository root: `pnpm env:start backend`, then `pnpm env:info --json` for the API's address.

## Where to start

| Path      | What it holds                           |
| --------- | --------------------------------------- |
| `domain`  | Bounded contexts, the database, logging |
| `workers` | Every Worker                            |
```

An owner's choice is one line: the choice, why, and the constant, file or test title that holds it.
Leave the reason out only when the owner says it stays private, and say to ask before changing it.

```markdown
## Owner choices

- The Coach runs only on Opus 5.5, for its cost, the quality of its answers and one model to test (`COACH_MODEL`).
```

## AGENTS.md

Only the rules that cost the most when missed, each one with its reason, at a normal volume: no bold, capitals or warnings, since a rule an agent can see the reason for needs no emphasis.
What is in the README, or in the root `AGENTS.md`, is not repeated.

```markdown
- A repository is bound to one user when it is made.
  No port method takes a user ID, so one person's data can never be read with another's session.
```

## Design note

What the part does for the people using TrainWise and the problem it solves, then how it works in plain sentences, then the rules that span files as a short list.
It lives beside the code, such as `backend/domain/contexts/<name>/README.md`.

```markdown
# Sync

A workout logged without signal is never lost, and shows up on every phone the person uses once one of them is back online.

The phone writes to its own database first and keeps each change in an outbox.
When it can, it sends the outbox to the API, which applies each change once, however many times it arrives.

- **Identity.** Every row gets its ID on the phone, so a retry never makes a second row.
- **Conflicts.** The later write to a field wins.
```

## Before and after

Before:

```markdown
# Sync

Pushes the outbox via POST /v1/changes with idempotency keys and pulls by cursor.
```

It starts with the machinery and never says what a person gets.
After:

```markdown
# Sync

A workout logged without signal is never lost, and shows up on every phone the person uses once one of them is back online.

The phone sends the changes it made offline to `POST /v1/changes`, each with a key so a change sent twice is applied once, and asks for what changed elsewhere since its last cursor.
```

The specifics stay; the reader now knows why they are reading them.
