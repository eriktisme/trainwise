---
name: writing-athlete-docs
description: "TrainWise's voice for the public docs website in docs/, written for athletes rather than developers: who the reader is, the words to use, how to talk about safety, pain, the Coach and numbers, and the shape of a page, with a before and after. Use when writing or changing any page under docs/, or anything else an athlete reads outside the app, such as a support reply or a release note. Not for READMEs, AGENTS.md files or design notes, which follow writing-docs, or the season log, which follows writing-season-log."
---

# Writing athlete docs

A page in `docs/` is read by an athlete, not a developer.
They want to know what TrainWise does for their training, how to do one thing in the app, and why the app behaves as it does, in that order.

This is the same voice the app speaks, moved to a longer page.
The app's rules are in [`packages/brand/src/voice.ts`](../../../packages/brand/src/voice.ts), each with a line the app ships: say why; offer, never order; put safety first, in plain words; say what is missing; describe, never blame.
The repository's rules for developer docs are in [`writing-docs`](../writing-docs/SKILL.md), and three of them hold here unchanged: state the condition with the claim, separate what is known from what is estimated, and name what does not work.
This skill adds what differs for an athlete.

## The reader

An endurance athlete who runs, rides, or both, often lifts, and is training for a race with a date.
They have a job and a life that gets in the way of the plan.
They have used other training apps, so they know taper, threshold, zones and fitness, but none of TrainWise's own words.
They already have the app.
They arrive from a link on one of its screens, from a link the Coach gave them or from a search, usually on a phone, with one question that screen raised, and they want to get back to training.

Write for that one question.
One page, "What TrainWise is", is for someone still deciding; there are no pricing or comparison pages.
Never explain what a long run is, and never assume they know what a Proposal is.

## What a page is about

The docs are about what is in the product, and nothing else.
Every page, and every section of one, maps to something the athlete can see or do in the app today, or to a rule TrainWise applies to their plan.

- **No roadmap.**
  No "coming soon", no "not yet", and no list of what is not built.
- **No training theory for its own sake.**
  Explain an idea only as far as the reader needs it to understand a screen or a rule: what Fitness is, because the app charts it; not how to periodise a season.
  A "How it works" page explains the rules TrainWise applies, as the app uses them, with no formulas and no research citations.
- **A limit is said where it matters**, on the page of the thing it limits, such as a forecast not covering a run longer than a marathon.
- **The test for any sentence:** which screen or which rule is this about?
  With no answer, it goes.

## Voice

Plain, specific and honest about what TrainWise cannot do.
Write like a coach who respects the athlete: says what the plan does, says why, and leaves the decision with them.

1. **Speak to the athlete.**
   Use "you" and "your", and call the product TrainWise, never "we".
   - Not: "The athlete accepts a Proposal before the Season Plan changes."
   - Write: "Nothing in your plan changes until you accept it."
2. **State the condition with the claim.**
   - Not: "TrainWise sends your workouts to your watch."
   - Write: "Once you accept a season plan, its runs and rides for the coming week go to your watch through Intervals.icu. Strength sessions stay in the app."
3. **Separate what TrainWise knows from what it estimates.**
   What was measured, what the athlete said and what TrainWise worked out are three different things, and the page says which one it is.
   - Not: "Your forecast is 3:42."
   - Write: "Your forecast is a range, such as 3:38 to 3:49, with how sure TrainWise is. It is an estimate, never a promise."
4. **Say what it does not do.**
   Every page that describes a feature says where it stops.
   - Not: "Forecasts work for any race."
   - Write: "There is no forecast for a run longer than a marathon, or for a ride likely to take over 6 hours."
5. **Say why.**
   A rule without its reason reads as an order.
   - Not: "A missed workout is not moved to the next day."
   - Write: "A missed workout is never squeezed into the days left, because cramming a week turns one missed day into too much load."
6. **Describe, never blame, and never cheer.**
   A missed week is a fact to plan around.
   A good week is progress the athlete made, not something TrainWise delivered.

**Words to avoid:** blazing, seamless, robust, battle-tested, world-class, simply, crush, smash, effortless, unlock, optimal, guarantee, and smart or AI-powered as praise.
Each one asks the reader to take your word for it.
No exclamation marks, and no em dash: use a comma, a colon or a plain hyphen.

## Words

- **Use the words on the screen.**
  Before naming a button, a tab or a choice, find it in `mobile/src` and copy it exactly, capitals included: **Accept** and **Decline**, **Time off**, **Waiting for you**, **What you train**.
  An athlete who reads a name here looks for it on their phone.
- **The word athletes already use comes first, then TrainWise's word, explained once.**
  On each page, the first time a TrainWise idea appears, tie it to the word other apps use, then keep to TrainWise's word.
  - "A race you train for is a goal event in TrainWise."
  - "When TrainWise wants to change your plan it makes a Proposal: what other apps call an adaptation, except that it waits for you."
  - The pairs: goal event and race; Proposal and adaptation; Draft and plan update; Forecast and race predictor or race time prediction; Activity and completed workout; Phase and training block.
  - Check-in and Try a change have no common word elsewhere, so say what each does the first time.
- **Name each abbreviation once, as an alias, where its idea is explained.**
  The app says Fitness, Fatigue, Form, Training Load and Threshold.
  The page that explains one says "Fitness, which other apps call CTL" once, so a search for CTL lands there, and never uses the abbreviation again.
  The same goes for ATL, TSB, TSS, FTP, LTHR and RPE.
- **Keep internal words out.**
  Match, Anchor, Resolution, Delivery, Update, Command, Usual Range, Disagreement, Interruption, Restriction, Version, Spend Cap and Training Engine never appear.
  Say what happens instead: "sent to your watch", "last updated", "time off", "what your doctor allows", "your usual", "TrainWise works out".
- **Every other word is [`GLOSSARY.md`](../../../GLOSSARY.md)'s.**
  A Workout is planned and an Activity is done, here as everywhere.
  Where the glossary and a screen differ, such as Goal Event against "goal event", the screen wins, because that is what the athlete sees.

## Safety, pain and the Coach

TrainWise is a training companion, not a medical tool, and a page never reads as though it were one.

- **Never diagnose, and never suggest a cause.**
  Say what TrainWise does with what the athlete tells it: "Tell TrainWise something hurts, and it offers to ease your coming days."
- **Say who to see, in the app's own words.**
  "If it still hurts in a week, or it gets worse, see a doctor or physiotherapist."
- **Never tell an athlete to train through pain, and never say training makes an injury less likely.**
  Not "strength training prevents injury".
  Say what the plan does: "Strength sessions train the legs and trunk that carry running and cycling."
- **Never promise an outcome.**
  Not "follow the plan and you will hit your target".
  Say what the plan is built to do, and how TrainWise tells you how likely each target is.
- **Safety beats the goal, and the page says so.**
  What a doctor allows, or what a pain report eases, is never overridden by a race or a target time.
- **The Coach is an AI, and every page about it says so once.**
  It runs on Claude, a model made by Anthropic, and it can be wrong.
  It explains, suggests and asks.
  It never changes the plan itself: anything it suggests is a Proposal the athlete accepts or declines, checked first against the same rules as every other change.
  Say what the Coach sends to Anthropic where a page turns it on, and how to turn it off.
- **Advice is tied to a rule, and labelled as advice.**
  A page gives coaching guidance only where it helps the athlete use a rule TrainWise applies, such as spacing between races beside what the plan does with two close ones.
  It says "as a rule of thumb", then says what TrainWise does when the athlete chooses otherwise, and never presents guidance as something the app enforces.

## Numbers

- **Give the number, its unit and what it applies to.**
  "A marathon gets a 3-week taper", not "a longer taper".
- **Say "about" when the app's own rule is approximate, and only then.**
  "A week counts as kept when you did at least about 80% of its planned load."
- **A range is written as a range**, "3:38 to 3:49" or "2 to 3 weeks", never as one number on its own.
- **A forecast always comes with how sure TrainWise is**, in the app's words: Not sure yet, Fairly sure or Sure.
- **Say where a number comes from when it is not TrainWise's own rule**: the athlete's watch, Intervals.icu, or common coaching practice.
- **Use the units the app shows**: kilometres, metres of climbing, hours and minutes as 1:45, watts, beats a minute.
- **Check every number against the code on the day you write it.**
  A number the code no longer backs is a bug: fix the page or drop the number.
- **Examples are made up and plainly so**: "such as an autumn half marathon".
  Never use the first athlete's own races, times or dates.

## The shape of a page

One page answers one question, in this order.

1. **What you get.**
   One to three sentences, straight after the title and with no heading: what this screen or choice does for your training, and when you would use it.
2. **How to do it.**
   Numbered steps, each starting with what to tap, with the screen's exact words in bold.
   Leave this out on a page that only explains.
3. **How it works.**
   The rules TrainWise follows and their reasons, with the numbers.
   A table when the reader compares things, such as A, B and C.
4. **What it does not do.**
   The limits that matter to someone reading this page, said plainly and in place.
5. **Related pages**, two or three links at most.

Frontmatter carries a `title`, a one-sentence `description`, `keywords`, the words a reader would search for that the page itself avoids or uses once, such as "CTL" or "B race", and `lastUpdatedDate`, the day the page was last checked against the app, as `2026-12-18`.
Set that date every time you check a page against the screens and the code, even when nothing needed changing, since it is the date the reader sees.

## Titles, headings and length

- **A title names the thing or the task in the reader's words**, in sentence case: "Race priorities", "Add a race", "Reporting pain".
  Titles and the navigation say "race", the word athletes search for, and each page introduces "goal event", the word on the screen, once.
  No "How to", no question, no product name, and nothing the reader has to already understand.
- **A heading says what is under it**, in sentence case, so the page can be read from its headings alone: "What a B race does to your week", not "Details".
  Two levels at most.
- **A page is 300 to 700 words.**
  Shorter is fine when the feature is small.
  Past 700, it is answering two questions: split it.
- **Short paragraphs, one idea each**, since most readers are on a phone.
- **One sentence per line in the file**, as everywhere in this repository.
- **A callout is for safety only.**
  One `<Warning>` or `<Note>` where missing it could hurt the athlete, and plain sentences everywhere else.
- **A screenshot only where the page cannot be followed without one**, and about 10 on the whole site at most.
  Each is taken by a Maestro flow, as a `takeScreenshot` step whose name starts with `docs-`, in the light and the dark theme, and kept under `docs/images/`.
  Never add one by hand: a picture no flow can retake shows an old screen after the next change.
  Show both with two `<img>` tags, `className="block dark:hidden"` for light and `className="hidden dark:block"` for dark, each with an `alt` that says what the screen shows.

## What's new

`docs/reference/whats-new.mdx` tells an athlete what changed in the app, and is written by hand in this voice.

- **A pull request that changes what an athlete sees adds an entry under Unreleased**, in the same change as the page for that screen.
  The entry gets its date when that version of the app is released, since an athlete should read about a change only once it is on their phone.
- **The test for an entry:** would an athlete notice it on their phone?
  Refactors, fixes nobody saw, backend work and anything behind a flag stay out.
- **An entry says what you get, then what changed, then links to the page**, in two or three sentences.
  No version numbers, no "we are excited", and nothing about how it was built.
- **Titles say what the athlete can now do**: "Your earlier weeks stay as you trained them", not "Past days preserved on Draft approval".

## Before you write

- Read the screen's code in `mobile/src` for what the app does today and for its words, the feature's code for its numbers, and its README for the rules that span files.
  If the app does not do it, the page does not say it, and what is behind a [feature flag](../../../mobile/README.md#feature-flags) is left out.
- Find the page that already explains an idea and link to it, rather than explaining it twice.

## Before and after

Before:

```mdx
---
title: 'Understanding Proposals'
---

TrainWise's smart adaptation engine seamlessly optimises your Season Plan.
When the Training Engine detects a Missed Workout, a Resolution is generated and delivered as a Proposal, which you can simply approve to keep your training on track and crush your goals!
```

It opens with machinery, uses words no screen shows, promises an outcome and never says what the athlete decides.
After:

```mdx
---
title: 'Changes you accept'
description: 'Why TrainWise asks before it changes your plan, and how to accept or decline a change.'
keywords: ['adaptations', 'plan update', 'proposal']
---

Nothing in your plan changes until you say so.
When TrainWise thinks a change would help, such as after a missed workout or a morning when you are not ready for a hard day, it makes a Proposal: what other apps call an adaptation, except that it waits for you.

## Accept or decline a change

1. Tap the bell to open **Waiting for you**.
2. Open the change to see what it moves and why.
3. Tap **Accept** or **Decline**.

If you decline, your plan stays exactly as it was.
```

The reader now knows what they get, what to tap and what happens if they say no, and every word is one they will find on their phone.
