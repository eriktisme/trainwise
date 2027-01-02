---
name: product-walk
description: Lives through one situation in the TrainWise app as an athlete would, on the iOS simulator, and brings Erik at most five ideas that would make it better, each with a screenshot and ranked by what it is worth to the athlete. Use when Erik types /product-walk, asks how the app feels, what is missing or what to build next for athletes. Not for reviewing a pull request, which is review-pr, nor for checking how one screen looks, which is visual-craft.
argument-hint: [situation, such as "first week" or "missed workout"]
---

# Product walk

Tests say that each part works, and nobody says what it is like to train with all of them.
This skill uses the app the way an athlete does and looks for what would make them glad they have it.

Change no code and file nothing.
One walk is one situation, because looking at everything finds only what is on the surface.

## 1. Choose the situation

Take the one Erik named, or ask through the question prompt, with your recommendation first.
Write down who the athlete is, what just happened and what they want from the app in the next minute.

| Situation        | What the athlete wants to know                  |
| ---------------- | ----------------------------------------------- |
| First week       | Is this plan really for me, and can I trust it? |
| An ordinary day  | What do I do today, and why?                    |
| After a session  | How did it go, and does it change anything?     |
| A missed workout | Am I behind, and what now?                      |
| Pain or illness  | What is still safe, and when do I start again?  |
| A busy week      | What can I drop or move without harm?           |
| Race week        | Am I ready, and what do I do until the start?   |
| After the race   | What did I achieve, and what comes next?        |
| A hard month     | Is it working?                                  |
| No signal        | Can I still see and do what I need?             |

## 2. Set it up

- Work in a worktree, on a simulator of its own, in the light theme, with the local backend and bundler, as [`mobile/README.md`](../../../mobile/README.md) says.
  Check that no other session is running Maestro, since two share one driver.
- Sign up an Athlete of its own with a `PREFIX` address, as `test-season.yaml` does, since the runner deletes an Athlete with a run's own tag when that run ends.
  For a first week, connect the fake Intervals.icu by hand as a new athlete would; for most others, start from `mobile/maestro/subflows/test-season.yaml`.
- Bring the situation about through the app, the development build's Try a change screen, and the subflows and scripts in `mobile/maestro`, never by editing the database.
- Drive the app with short throwaway flows, run with `pnpm --filter mobile e2e <flow> --device <udid>` and never committed.
  When it cannot be brought about, say so and choose another rather than imagining the screens.
  Race week needs an athlete with a race within 7 days, and no signal can only be imitated by `act-offline`.

Two things are not real here: the Coach's answers come from a fake, and the training is made up.
Judge where and when the Coach speaks, never what it says.

## 3. Walk it

- Start from the home screen of the phone, and go where the athlete would go, not where you know the answer is.
- At each screen, take a screenshot, look at it, and note what the athlete thinks, what they do next and what they still do not know.
- Count the taps to what they came for, and note each wait, dead end and word they would not know.
- Note the good moments too, so nobody improves them away.
- Then ask what a good human coach would have said or done at that moment, and whether the app did.

## 4. Turn notes into ideas

- Check each against the code, [`PRODUCT.md`](../../../PRODUCT.md), the "Owner choices" in the READMEs and the open issues.
  Drop what is built, filed or decided against, and name the issue when one is close.
- See how training apps handle the same moment, such as Runna, TrainingPeaks, Garmin and Whoop, and say what comes from a source and what from memory.
- Prefer one idea that changes the moment over five that polish it, and include what could be taken away.
- Keep plain faults apart from ideas: a fault goes to Erik as a fault, with the steps that show it.

## 5. Bring it to Erik

Delete the Athlete from the app's own account menu, since the clean-up script also takes other sessions' test Users.
Then stop every service you started, and delete the simulator and the worktree.
Keep the screenshots in the scratchpad, and give each one's full path.
Then give, in this order:

- the walk in a few lines, as the athlete lived it, with the best moment and the worst;
- at most five ideas, best first, each with its screenshot, what the athlete gets, why it matters in this situation, and whether it is small or large;
- the faults found, and what could not be walked.

Ask through the question prompt, multi-select, which ideas to take further.
Each one chosen goes through the [grilling skill](../grilling/SKILL.md) before it becomes an issue.
Keep the screenshots out of the repository, its issues and its pull requests; an issue describes the moment in words.
