---
name: writing-season-log
description: "Drafts a weekly entry of the season log on trainwise.dev: the owner's own season coached by TrainWise, told as it happens, in his voice, with every number from real data. Covers the raw material to gather, how the owner's voice guide changes for an athlete reader, the rules for one entry, the blind review by a second agent and how the owner's edits feed back into this skill. Use when drafting, reviewing or editing a season log entry, such as the Monday draft after the Weekly Review. Not for a docs page, which follows writing-athlete-docs, or a README, which follows writing-docs."
---

# Writing the season log

The season log is a public, dated diary of one real season, the owner's, coached by TrainWise.
Each entry tells one week as it happened, under the Season Plan it belongs to, and the log publishes the Forecast before a race and the real result after it, even when the Forecast missed.
It is how most people will first meet TrainWise, so its whole job is to be believed.

The reader is an endurance athlete deciding whether to trust TrainWise with their own season.
They know taper, threshold and long runs, and they have seen enough glossy training-app marketing to smell it.
After an entry they should think: "that is what it would be like to train with this, bad weeks included."

An agent drafts each entry, a second agent reviews it, and Erik edits, approves and publishes it.
The log's page is built by issue #492 and does not exist yet, so this skill describes the entry, not the page; until the page exists, a draft goes to Erik and nowhere else.

## Voice

The entry is written as Erik, so his voice guide comes first: read `~/.agents/VOICE.md`.
It lives outside this repository because it is personal; never copy it, or anything from it, into the repo.
If you cannot read it, draft in plain, calm first person and tell Erik the draft was written without his voice guide.

The guide was written for his engineering blog, whose reader is a technical decision-maker.
For the season log:

- **Unchanged:** the conversational register, opening on something that happened; the calm, candid, curious tone; humour kept to headings, captions and asides; the language rules, including American spelling and no em dash; and the whole "Never sound like" list.
  The rest of trainwise.dev and the repo spell the British way; the season log keeps Erik's American spelling on purpose, so don't change one to match the other.
- **The test changes.** Not "I can use this on Monday" but "I believe this happened, and I can see how TrainWise behaved".
  Something an athlete can take away is welcome, never required.
- **The sport analogy rule does not apply.** The whole log is sport, so there is no analogy budget; if an analogy helps, it comes from outside sport.
- **The context rule turns around.** Endurance words such as taper, threshold, zones and long run stay bare.
  TrainWise's own words, such as Proposal, Forecast and Kept Week, get the athlete's word once, as in the Words section of [`writing-athlete-docs`](../writing-athlete-docs/SKILL.md).
- **The frame changes.** 400 to 700 words, not a blog article's length, closing with what is next week, not with "On Monday" or a question.
- **Background stays out.** The guide's background on Erik's work and other projects appears only if Erik puts it in that week's lines.
- **"I" is Erik, the athlete.** TrainWise is named as TrainWise, never "we".

## Raw material

Gather it before writing a word, for the week from Monday to Sunday:

- The Weekly Review: what the week did for the Goal Event and whether it was a Kept Week.
- Every Proposal TrainWise made, and whether Erik accepted or declined it.
- How each Forecast moved, with its range and how sure TrainWise was.
- The Activities as Intervals.icu recorded them.
- Two or three lines from Erik on how the week felt.

If Erik's lines are missing, ask him for them through the question prompt, and never write how the week felt on his behalf.
If a source cannot be reached, ask Erik for a screenshot or an export rather than working the number out.

## Rules for an entry

1. **One story.** A decision, a surprise or a mistake, not a list of the week's sessions.
   The other sessions appear only where they serve that story.
2. **A headline that makes a claim**, such as "I declined the Coach twice, and was right once", never "Week 12 update".
3. **Every number comes from the raw material.** Never invent, estimate or round one into something new.
   If a number the story needs is missing, the draft says so to Erik in place, as `[missing: last week's Forecast range]`, rather than filling it.
4. **Honest when it goes wrong.** A missed week, a declined Proposal, a Forecast that got worse or a time TrainWise got it wrong is the story, not a footnote.
5. **Never a sales pitch.** TrainWise appears as what happened, never as what it promises.
   Say only what the app does today, as the root `README.md` lists under "What works today", in the words its screens use, and nothing about price or what is coming.
   The Coach, when it appears, is an AI and the entry says so once.
6. **One real image**, an app screenshot or a chart from real data, introduced in the sentence before it, with a short caption on what to notice.
   Crop out anything private: an email address, other people, and any map that shows where a route starts.
7. **Close with next week**: what is planned and what Erik is watching for, in two or three sentences.

## Health

Erik has chosen to be open about his own medical events in his own season log, surgery and recovery included.

- Say what Erik said in that week's lines, no more and no more precisely, and nothing from any other source.
- Never name a diagnosis he did not name, and never give the reader medical advice.
  The safety rules in [`writing-athlete-docs`](../writing-athlete-docs/SKILL.md) hold: never train through pain, never promise an outcome.
- Never mention anyone else's health, and no other person's name or details without Erik saying they agreed.
- Nothing medical goes into this repository, this skill included: the specifics live only in the entry Erik approves.

## Making an entry

1. Gather the raw material, and ask Erik for what is missing.
2. Find the story: the one thing this week that an athlete would want to know TrainWise did, or failed to do.
3. Draft it, then add a **Sources** list under it for Erik and the reviewer, every number in the entry beside where it came from.
   The list is never published.
4. Hand the draft, its Sources and this skill to a second agent, with none of how it was made, and ask it to check:
   - Is it one story, under a headline that makes a claim?
   - Is every number in Sources, and does it match?
   - Does it sound like `~/.agents/VOICE.md`, as changed above, and break none of its "Never sound like" list?
   - Does it pitch, promise, mention price or say anything the app does not do today?
   - Does it say anything about health beyond Erik's lines, or about anyone else?
5. Fix what the review finds, then give Erik the draft, its Sources and the review's findings.
6. Once Erik has published his edited version, compare it with the draft.
   For each edit with a reason that would recur, propose an addition through the question prompt: to this skill for a rule, or to `~/.agents/VOICE.md` for how Erik sounds.

## Before and after

The examples are made up, numbers included.
Before:

> **Week 12 update**
>
> Another great week of training with TrainWise! I did 4 runs, 2 rides and 2 strength sessions, 9:40 in total. TrainWise's smart engine adapted my plan perfectly, and my Forecast improved. Next week: more of the same!

It lists sessions, cheers, praises the product and gives a Forecast with no range.
After:

> **I declined a shorter long run, and the Forecast noticed**
>
> On Thursday my legs still felt Tuesday's intervals, and TrainWise offered to cut Saturday's long run from 2:30 to 1:45.
> I declined, which in hindsight was the ego talking.
> ...

One decision, told as it happened, with the reader left to judge whether TrainWise was right.
