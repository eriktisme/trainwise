---
name: build-pr
description: Takes one TrainWise issue from an open issue to a pull request that is ready to merge, with a worktree, tests, a simulator check, an independent review by a fresh agent and green CI. Use when Erik types /build-pr with an issue number, or asks to build, pick up or work on an issue. Not for a feature that is still vague, which is grilling, and not for reviewing a pull request that exists, which is review-pr.
argument-hint: <issue number>
---

# Build a pull request

[`AGENTS.md`](../../../AGENTS.md) holds the rules for a change, under "Done means" and "How to change code".
This skill puts them in order and adds the step that is easiest to skip: a review by someone who did not write the code.

## 1. Check the issue is ready

- Read the issue and its comments, then what its "Before you start" names.
- Check that it is not built already, that no open pull request builds it, and that what it waits on is merged.
- When what the athlete gets or a product decision is open, ask Erik through the question prompt, as "Ask in rounds" of the [grilling skill](../grilling/SKILL.md) says.
  An agent without the question prompt hands the question to whoever started it, and goes on with what does not depend on it.
  Write the answer into the issue, also when the question comes up while you build, since the reviewer holds the change to it.
  When a screen has no chosen direction, use the [design-then-build skill](../design-then-build/SKILL.md).
  A question with a recommended default in the issue is settled by that default.
- When it is too large for one pull request, stop and propose how to cut it, as the grilling skill does, before building the first slice.

## 2. Build it

- Follow "Done means" from the worktree up to the open pull request, and commit each piece as it works.
- Go through the issue's "Done when" line by line before opening it, and prove each with the test, flow or command it names.
  A line only Erik can do, such as a deploy or a check on a real phone, goes under "Before you merge" in the pull request.
  Any other line you could not prove is not done: finish it, or ask Erik whether it may go.
- For anything a person sees, run the flows in light, take one dark screenshot of each changed screen, and hold them all to the [visual-craft skill](../visual-craft/SKILL.md) before opening the pull request.

## 3. Have it reviewed

A change to Markdown alone skips this step.

- Start a new agent, not a fork, since a fork has read your reasoning and tends to agree with it.
- Give it only this: "Use the review-pr skill on pull request #n".
  It makes a checkout of its own, so you can keep working in yours.
  Do not explain the change, defend a choice or say where to look.
- Keep working on CI failures meanwhile, but push nothing until the review is in, so it describes the code that is there.

## 4. Fix in one round

- Pass on to Erik, in chat only, everything in the reviewer's reply that is not in its comment: what it held back, faults that were there before, and its questions for Erik.
  Fix an older fault in this pull request when it is in the area you are changing.
- Check each finding against the code before you act on it, because a reviewer can be wrong.
- Fix what is right, and reply on the pull request with the reason for each finding in the reviewer's comment that you do not fix.
  Answer everything else the reviewer raised in chat only.
- Push the fixes for the review and for CI together, then ask the same reviewer to look again.
- After three rounds with a blocking finding still open, stop and put the disagreement to Erik through the question prompt.

## 5. Hand it over

It is ready when CI is green and, unless it is Markdown alone, the last review passed on the newest commit.
A later merge from `master` without conflicts needs green CI, not a new review.

Then tick each proven line of "Done when" in the issue, and leave Erik's own lines open.
Do it now, because merging closes the issue.

Stop every service and simulator you started, then tell Erik, in a few lines:

- what the athlete can now do;
- a screenshot of each new or changed screen, in every state the issue names, such as empty, offline and failed;
- what Erik should try, for a screen or a training decision;
- what the reviewer raised that is not on the pull request;
- what was not checked, and every line of "Done when" that is Erik's, with when to do it: before the merge, after the deploy or the next morning.
