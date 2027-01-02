---
name: design-then-build
description: "Proposes two or three alternative designs for a mobile screen or flow on a design canvas, built on the app's tokens and checked with visual-craft, lets Erik pick or mix them through the question prompt, and only then builds the chosen one. Use when asked to propose, explore or rethink how a screen or flow in the TrainWise app should work, such as today's Workout, approving a Proposal or a Check-in, before any component code is written. Not for a small fix to a screen whose direction is settled."
---

# Design, then build

Code written before the direction is chosen gets rewritten once it is.
Pictures are cheap to throw away, so the alternatives are drawn first and the code follows one of them.

## 1. Read what is there

- Read the screens and components the flow touches, so every option starts from the real data and the real states.
- Read `.claude/skills/visual-craft/SKILL.md`, and `packages/brand/src/quiet.css` for the tokens.
- List the states each option must survive: nothing yet, one item, many, offline, syncing, a failed sync, and a permission the person has not granted, such as Health access or notifications.
- List the product questions the screen raises but cannot answer by itself.
  When there are several, settle them with the [grilling skill](../grilling/SKILL.md) before drawing; options drawn on open questions get chosen by nobody.

## 2. Draw the alternatives

- Start a design canvas with the Artifact tool's quickstart, intent `design`, and draw two or three options that differ in how they work, not only in how they look.
  Name each by its idea, such as "today first, then the week" or "the plan as a timeline", so they can be mixed in words.
- Draw each on a phone frame, 320 points wide first and then a large phone, in both themes.
- Draw the hard states beside the happy one: offline, a sync that failed, an empty history.
- Give each screen and each sheet at most one filled button, for the step a person most likely takes next, within reach of the thumb.
- Run the visual-craft checks against each option before showing it.

## 3. Let Erik choose

- Send the canvas link with a short line per option on what it is good and bad at.
- Ask through AskUserQuestion, with the recommended option first, one decision per question: the direction, then any structural change such as new routes.
  Offer a mix when parts of two options are stronger than either alone.

## 4. Build the chosen one

- Build it under `mobile/src`, with routes in `src/app` and everything else beside the feature it serves.
- Put the logic a person would notice, such as which Activity matches which Workout or how a Readiness range is worded, in plain TypeScript with a Vitest spec.
- Add or extend a Maestro flow in `mobile/maestro` for the journey, and run it on a simulator.
- Take simulator screenshots in light, and one of each changed screen in dark, compare them with the chosen option, and say where the build departs from the canvas and why.
- The canvas is private to Erik, so the pull request, the issue and the repo never link it, name it or point to it, not even as "option C of three".
  Describe the chosen design itself, state by state, so the issue stands alone, and let its Before you start point to code, READMEs and `GLOSSARY.md` terms a reader can open.
- Remove the `design` label once the chosen design is in the issue.
