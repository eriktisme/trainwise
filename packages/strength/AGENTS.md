# @repo/strength

`README.md` has what is here.
These are the rules that cost the most when missed.

- The Training Engine plans from this code, so a change here can change a Season Plan.
  Run the engine's golden specs, and treat a changed plan as an engine change, as `backend/domain/engine/README.md` describes under Golden scenarios.
- It runs on the phone too, so it stays pure TypeScript with no dependency, and keeps to what Hermes has: no `toSorted`, `toReversed`, `toSpliced` or `with`.
- The phone and the server must reach the same answer from the same edits, so anything either side decides about a change to a strength Workout belongs here, not in one of them.
