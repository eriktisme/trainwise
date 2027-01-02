---
name: grilling
description: Questions Erik about a TrainWise feature, plan or idea, round by round, until nothing is left to guess, then writes what was settled as an issue an agent can build from. Use before a feature is designed or filed, when an idea is still vague, or when Erik says "grill me". Not for choosing how a screen looks, which is design-then-build, and not for a small fix.
---

# Grilling

An agent given a vague feature builds the plainest version of it, or the wrong one.
This skill settles what the feature should be while changing it still costs one answer.

Adapted from Matt Pocock's [grilling skill](https://github.com/mattpocock/skills/tree/main/skills/productivity/grilling), MIT licensed.
Here the questions go through the question prompt, they cover what an endurance athlete needs, and the result is an issue.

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

## 4. Write down what was settled

- Sum up the decisions in a few lines, and ask Erik through the question prompt whether that is the feature.
  Build and file nothing before the answer is yes.
- Write it as an issue from [`slice.md`](../../../.github/ISSUE_TEMPLATE/slice.md), with each decision and its reason under "What it includes".
  Split it when it does not fit one pull request, with each slice useful to an athlete by itself.
- Keep Erik's personal goals, his health and anything from `.private/` out of the issue.
- If a screen still needs a direction, add the `design` label and continue with the [design-then-build skill](../design-then-build/SKILL.md).
