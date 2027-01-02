---
name: grilling
description: Questions Erik about a TrainWise feature, plan or idea, round by round, until nothing is left to guess, then cuts what was settled into small issues an agent can build one at a time. Use before a feature is designed or filed, when a large one needs cutting into slices, when an idea is still vague, or when Erik says "grill me". In this repository it replaces any other grilling skill. Not for choosing how a screen looks, which is design-then-build, and not for a small fix.
---

# Grilling

An agent given a vague feature builds the plainest version of it, or the wrong one.
This skill settles what the feature should be while changing it still costs one answer.

Adapted from Matt Pocock's [grilling skill](https://github.com/mattpocock/skills/tree/main/skills/productivity/grilling), MIT licensed.
Here the questions go through the question prompt, they cover what an endurance athlete needs, and the result is a set of small issues.

## 1. Look it up first

Facts are your job, and decisions are Erik's.
Never ask what you can find out.

- Read what [`PRODUCT.md`](../../../PRODUCT.md) and [`GLOSSARY.md`](../../../GLOSSARY.md) say about it, and "Owner choices" and "Limits" in the READMEs it touches.
  Do not reopen a settled choice; if the feature conflicts with one, ask about that conflict.
- Read the code, the open issues and the merged pull requests, since part of it may be built already.
- Research how other training apps solve it, such as Runna, TrainingPeaks, Garmin and Strava, and say which claims come from memory rather than a source.

## 2. Ask in rounds

Treat the feature as a tree, where each decision opens the ones that depend on it.
A round asks only what can be answered now; a question that depends on another answer waits for the next round.

- Ask through AskUserQuestion, at most four questions a round and one decision each, with your recommended answer first and its reason.
- Make each question stand on its own, with a concrete case: "You planned a 90 minute ride and got home after 50. What should tomorrow show?"
- Use multi-select when collecting ideas, and a single choice when only one answer can hold.
- Ask about what the athlete gets and how the parts of TrainWise work together, never about libraries or code.
- When an answer conflicts with an earlier one, `PRODUCT.md` or the code, say so and ask which holds.
- When a word is vague or used two ways, settle it with the [domain-modeling skill](../domain-modeling/SKILL.md).

## 3. Cover what gets missed

Before you stop, each of these is settled, or does not apply:

- **The athlete and the moment.**
  Who needs this, when, and what they do today without it.
- **The best version.**
  What would make an athlete tell a training partner about it, and which part of that belongs in the first slice.
- **Running, cycling and strength together.**
  What it does to the other sports in the same Week.
- **Safety.**
  What it does with pain, illness, time off and missed Workouts, which never lead to extra load.
- **Control and reasons.**
  What changes only after the athlete approves it, and what reason they see.
- **Who decides.**
  What the Training Engine calculates, and what the Coach only explains.
- **The hard states.**
  Nothing yet, little history, offline, a failed sync, a missing permission, and a plan that changed in the meantime.
- **What it leaves out.**
  What a reader would expect here but will not get, and why.
- **How we will know.**
  What an athlete can see, or a command can show, once it works.

## 4. Agree, then cut it into slices

Sum up the decisions in a few lines, and ask Erik through the question prompt whether that is the feature.
Build and file nothing before the answer is yes.

When the feature turns on a screen with no direction yet, choose that first with steps 1 to 3 of the [design-then-build skill](../design-then-build/SKILL.md), since the design decides where to cut.

Then cut it, because an agent given too much loses the thread and a huge pull request hides its faults from a reviewer.

- **Cut by what the athlete gets, never by layer.**
  Each slice runs from the database to the screen and is worth using by itself: "see why today changed", not "the API for reasons".
- **Put the thinnest whole version first,** then what makes it great, each as its own slice, so the best part is planned rather than forgotten.
- **One slice is one agent, one sitting and one pull request.**
  Cut again when its "Done when" has more than about five lines, or it changes more than one journey.
  Do not cut so small that a slice gives the athlete nothing.
- **Split off groundwork only when two slices need it,** and give it the `foundation` label.
- **A change that touches everything at once,** such as renaming a stored field, goes in three steps: add the new form, move everything over, remove the old one.
- **Name what really blocks what.**
  A slice waits for another only when it cannot be built without it, so the rest can go side by side.

Show Erik the slices in order, each with what the athlete gets and what it waits for, and ask whether to merge, split or drop any.

## 5. File the slices

- Write each as an issue from [`slice.md`](../../../.github/ISSUE_TEMPLATE/slice.md), with its decisions and their reasons under "What it includes", and what it waits on set with `gh issue create --blocked-by`.
  There is no separate spec: a decision lives in the slice it shapes.
  Slices of a stage carry its milestone; make no new one.
- Before filing, keep the drafts as files outside the repository, and have a new agent read only those and list what it would have to guess.
  Settle each guess with a fact, a decision already made, or one more question to Erik.
- Keep Erik's personal goals, Erik's health and anything from `.private/` out of the issue.
- If a screen still needs a direction, add the `design` label and choose it with steps 1 to 3 of the [design-then-build skill](../design-then-build/SKILL.md) before anyone builds it.
- Build in a new conversation, from the issue alone, with the [build-pr skill](../build-pr/SKILL.md).
