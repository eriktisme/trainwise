---
name: writing-season-log
description: "Drafts a weekly entry of the season log on trainwise.dev: the owner's own season coached by TrainWise, told as it happens, in his voice, with every number from real data. Use when drafting, reviewing or editing a season log entry, such as the Monday draft after the Weekly Review. Not for a docs page, which follows writing-athlete-docs, or a README, which follows writing-docs."
---

# Writing the season log

The season log is a public, dated diary of one real season, the owner's, coached by TrainWise.
Each entry tells one week as it happened, and the log publishes the Forecast before a race and the real result after it, even when the Forecast missed.
It is how most people will first meet TrainWise, so its whole job is to be believed.

The reader is an endurance athlete deciding whether to trust TrainWise with their own season.
They know taper, threshold and long runs, and they can smell glossy training-app marketing.
After an entry they should think: "that is what it would be like to train with this, bad weeks included."

An agent drafts each entry, a second agent reviews it, and Erik edits, approves and publishes it.

## Voice

The entry is written as Erik, so read `~/.agents/VOICE.md` first.
It is personal and lives outside this repository; never copy it, or anything from it, into the repo.
If you cannot read it, draft in plain, calm first person and tell Erik the draft was written without it.

The guide was written for his engineering blog. For the season log:

- **Unchanged:** the register, opening on something that happened; the calm, candid, curious tone; humour kept to headings, captions and asides; the language rules; and the whole "Never sound like" list.
  That includes American spelling ("kilometers"), while the rest of trainwise.dev spells the British way: keep both, on purpose.
- **The test changes** to "I believe this happened, and I can see how TrainWise behaved". A takeaway is welcome, never required.
- **No sport analogy budget:** the whole log is sport, so an analogy, if any, comes from outside it.
- **Endurance words stay bare;** TrainWise's own words, such as Proposal, Forecast and Kept Week, get the athlete's word once, as in [`writing-athlete-docs`](../writing-athlete-docs/SKILL.md).
- **The frame:** 400 to 700 words, closing with next week, not "On Monday" or a question.
- **"I" is Erik, the athlete.** TrainWise is TrainWise, never "we". His work and other projects appear only if his lines put them there.
- **Use his own words** from his lines where they fit, rather than paraphrasing his feelings.
- **The one exception to `writing-athlete-docs`:** its rule against using the first athlete's own races, times and dates does not apply here; they are the material.

## Before writing

The week is the one that ended yesterday, Monday to Sunday.
Each week's working files live in `.private/season-log/<Monday's date>/` in the main checkout, never in a worktree or in git; from a worktree, that is `$(git rev-parse --path-format=absolute --git-common-dir)/../.private/season-log/`.

1. **Last week first.** If last week's entry is published, compare it with its saved draft (step 7 below). Read the last three entries: answer what the last one said Erik was watching for, and never retell a story.
2. **The data.** Use the export of #598 for the week: the Weekly Review and Kept Week, every Proposal and Erik's answer, each Forecast as it moved, and the Activities. Until #598 is built, ask Erik for screenshots of the Weekly Review, the Goal Event's Forecast and the week's Proposals. Never query the production database or the API with anything else.
3. **Erik's lines.** Ask him through the question prompt for two or three lines on how the week felt. Never write how it felt on his behalf.

Save the data, his lines and every draft in the week's folder.

## Rules for an entry

1. **One story.** A decision, a surprise or a mistake, not a list of sessions; other sessions appear only where they serve it.
2. **A headline that makes a claim**, such as "I declined the Coach twice, and was right once", never "Week 12 update".
3. **Every number as the source shows it.** Never invent, estimate or derive one, differences and percentages included, unless the Sources list shows the sum.
   A missing number stays in place as `[missing: last week's Forecast range]`.
4. **A Forecast always carries its range and how sure TrainWise was.**
5. **Honest when it goes wrong.** A missed week, a declined Proposal, a worse Forecast or a time TrainWise got it wrong is the story, not a footnote.
6. **Never a sales pitch.** Only what the docs website in `docs/` says TrainWise does, in its screens' words, nothing about price or what is coming. The Coach is an AI, and the entry says so once.
7. **One real image**, an app screenshot or a chart from real data, introduced in the sentence before it, with a short caption on what to notice.
8. **Close with next week** in two or three sentences: what is planned and what Erik is watching for, within the privacy rules.

## Weeks that differ

- **The first entry:** who Erik is as an athlete, his Goal Events and the Forecast as it stands.
- **Almost no data** (rest, illness, surgery): the story is what TrainWise did with the gap: the time off, what it replanned and how the Forecast moved. 200 words is fine; never pad.
- **Before a race:** state the Forecast range and how sure TrainWise is, published before the start.
- **The race result:** quote the Forecast from the pre-race entry as published, never re-read from the app, then the official result and the gap, before any explanation.
- **TrainWise got it wrong:** say whether it was a bug or a judgment call. A bug links its public issue; never say it is fixed unless the fix is merged.

## Privacy and health

Erik has chosen to be open about his own medical events, surgery and recovery included.

- Say what his lines say, no more and no more precisely. Never name a diagnosis he did not name.
- Describe what Erik did about pain or illness; never recommend it. The safety rules in [`writing-athlete-docs`](../writing-athlete-docs/SKILL.md) hold.
- Weight, sleep, heart-rate variability and resting heart rate appear only if his lines raise them.
- Never give a future session's place or time of day, a date he will be away before it has passed, a home, work or hospital location, or a clinic's or doctor's name.
- Images: remove every map, other athletes' names, notifications, email addresses and the status bar.
- Never mention anyone else's health, and no other person's name without Erik saying they agreed.
- Nothing medical goes into this repository except the published entry Erik approved; drafts, his lines and Sources never do.

## Making an entry

1. Do everything under "Before writing".
2. Find the story: the one thing this week an athlete would want to know TrainWise did, or failed to do.
3. Draft it, with a **Sources** list under it, never published: every number beside where it came from.
4. Hand a second agent the draft, its Sources, the week's data, Erik's lines and this skill, with none of how it was made, and ask:
   - One story, under a headline that makes a claim? 400 to 700 words, or under for a week with almost no data?
   - Every number in the data, written as the source shows it, and every Forecast with its range?
   - Every feeling, motive or sensation traceable to Erik's lines?
   - Does it sound like `~/.agents/VOICE.md` as changed above, and break nothing in "Never sound like"?
   - Any pitch, promise, price or claim beyond what the docs website says? Anything that breaks "Privacy and health"?
5. Fix what it finds, then give Erik the draft, its Sources and the findings. If he wants posts for X or the Strava Activity, the same rules apply, in one or two sentences with the link.
6. Once he approves it, add it to `site/content/season-log/`, as [`site/README.md`](../../../site/README.md) describes, with the Forecasts as the app showed them that day.
7. Once he has published, compare his version with the draft. For each edit with a reason that would recur, propose an addition through the question prompt: to this skill for a rule, or to `~/.agents/VOICE.md` for how he sounds.

## Before and after

Made up, numbers included. Before:

> **Week 12 update**
>
> Another great week of training with TrainWise! I did 4 runs, 2 rides and 2 strength sessions, 9:40 in total. TrainWise's smart engine adapted my plan perfectly, and my Forecast improved. Next week: more of the same!

It lists sessions, cheers, praises the product and gives a Forecast with no range. After:

> **I declined a shorter long run, and the Forecast noticed**
>
> On Thursday my legs still felt Tuesday's intervals, and TrainWise offered to cut Saturday's long run from 2:30 to 1:45.
> I declined, which in hindsight was the ego talking.
> ...

One decision, told as it happened, with "the ego talking" taken from his lines, and the reader left to judge whether TrainWise was right.
