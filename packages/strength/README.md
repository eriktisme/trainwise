# @repo/strength

What the phone and the server both need to change a strength Workout, written once so a change made offline on the phone is the one the server accepts.
An athlete with Hevy can swap an exercise, change its sets and reps, and reorder a strength Workout with no signal, and the server checks the same change again when it arrives.

It holds the Training Engine's strength catalogue and what each strength Workout Template prescribes, the search of the Athlete's Exercise List, how an exercise from that list is sized from its closest catalogue Exercise, each Exercise's range of sets and reps, and the load rule a changed Workout must keep.
The engine plans from the same catalogue and templates, so a swap in the app and one through the Coach give the same sets, reps and rest.
Why each range is what it is stands beside it in `ranges.ts`, and the rules a change keeps are in the [engine's README](../../backend/domain/engine/README.md#changing-a-strength-workout-by-hand).

## What you will find

- `catalogue.ts`: the catalogue, the Exercise List's shape, and `closestExercises`, which ranks the catalogue by how close each is to an exercise from Hevy.
- `sessions.ts`: what each strength template holds, and `prescriptionOf`, how a template of a Workout's minutes prescribes an Exercise.
- `ranges.ts`: each strength Exercise's range of sets and reps, or seconds of a hold.
- `cues.ts`: how hard a set should feel and how to do it, in the words both the app and Hevy's notes show.
- `last-lifted.ts`: what the Athlete lifted last time and when to add weight, in the same words in both.
- `search.ts`: `searchExerciseList`, the search of the Exercise List the Coach and the app share.
- `changes.ts`: `editExercises`, which applies the Athlete's edits to a Workout or says why not, `sessionLoad`, the Workout's load once its sets and reps change, and `fitsWeek` and `mostThatFits`, the Week's load limit.

It depends on nothing and reads no clock, network or randomness, as the engine's purity spec checks.
