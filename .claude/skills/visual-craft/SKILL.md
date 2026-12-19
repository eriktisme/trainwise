---
name: visual-craft
description: 'Visual craft checks for anything a person sees: hierarchy, spacing, text, depth, images, finishing touches, diagrams and data, and motion, haptics and waiting, with rendered before and after comparisons and a symptom-to-fix table. Use when building or reviewing a screen in the TrainWise mobile app, a diagram or a results table. Also use when someone says a screen "looks off", "feels cluttered" or "looks unfinished" without saying why.'
---

# Visual craft

Six checks to run before you call a piece of interface done, one for diagrams and data, and one for how it moves and waits.
They are craft judgements rather than rules a linter can settle, which is why they are written down.

**If the task is "fix this" rather than "build this", start at `references/diagnose.md`.**
Complaints about interfaces are almost always vague.
That file maps each vague symptom onto the specific, mechanical thing that is wrong.

## Before anything: colour lives in one place

`packages/brand/src/quiet.css` holds every real colour value, as Tailwind theme tokens that Uniwind reads, and everything else names a semantic token.
TrainWise uses the Quiet design system: neutral greys and one blue accent, set in Inter.
Its tokens live in `quiet.css`, which the app's `mobile/src/global.css` imports and the brand book (`pnpm --filter @repo/brand brandbook`) shows: the colours in light and dark, and the type, spacing and corner scales.
The set grows by adding tokens there, never by writing a colour in a component.

Do not mix a shade, reach for a hex value, or "just darken it a bit".
Use the nearest existing token.
If the token you want does not exist, say what you need in words ("wants one step lighter than the card surface"), use the nearest token meanwhile, and keep going.

## How to work

**Design the smallest phone first.**
A screen laid out on a large phone sprawls, because the space is there to fill.
Start at 320 points wide, where the constraints are real, then widen it and relax only what felt cramped.

**Design for a thumb and a glance.**
TrainWise is opened on the go: before a run, on a treadmill or a trainer with sweaty hands, and in a glance at the plan between meetings.
During a Workout the watch records and the phone is the reference, so it must be read in a second without a second hand.
Primary actions sit in reach of the thumb at the bottom of the screen, touch targets are at least 44 points, and the number that matters right now is readable at arm's length.

**Get the hierarchy right before you reach for a semantic colour.**
If a page only works once something wears a status colour or the accent, the ranking underneath it is wrong.
Weight, spacing and `text-muted` should carry it, so state colour means state rather than emphasis.

**Choose a value by elimination, not by feel.**
Guess the step you think is right, then compare it with the step on each side.
If an outer one wins, repeat with that as the new middle.

**Start with too much space and remove it.**
Adding space until something stops looking bad gets you the minimum.
Dense is a legitimate decision, but it is not a default.

## The checks

Run these against the thing you built, at a real width, with real content.
Each reference file carries rendered before and after comparisons.

### 1. Hierarchy: is the most important thing the loudest thing?

Rank the elements by how much they matter, then by how much attention they take.
If the two lists differ, fix it, preferably by de-emphasising the surroundings.

Count the filled buttons on the screen, and in each open sheet on its own.
More than one means two actions are shouting for the same attention: keep the next step filled and make the rest outline.

See `references/hierarchy.md`.

### 2. Spacing: is every gap on the scale, and does every gap mean something?

Spacing carries grouping.
If two gaps are nearly the same size, a reader cannot tell what belongs to what.

See `references/spacing.md`.

### 3. Text: does it sit on the scale, and can it be read?

Line length has a ceiling, mixed sizes align on their baseline, and letter-spacing is almost never yours to set.

See `references/text.md`.

### 4. Depth: is elevation expressed the way this system expresses it?

Check whether the theme shows depth with shadow or with surface, because using the wrong one can make hierarchy vanish in the other theme.
Depth that exists only to look nice is noise.

See `references/depth.md`.

### 5. Images: is the content defended against?

An image will arrive at the wrong size, at the wrong aspect ratio, or not at all.
Text over an image needs contrast that holds for every image.

See `references/images.md`.

### 6. Finishing: what does this look like when there is nothing in it?

Check empty, first-run, one item and forty items.

See `references/finishing.md`.

### 7. Diagrams and data: can the reader trust what they are looking at?

A diagram draws the real mechanism, a failure survives without colour, and every number carries its conditions.

See `references/diagrams-and-data.md`.

### 8. Motion, haptics and waiting: does it feel calm and precise?

TrainWise should feel like a coach you trust: quiet, quick, and delightful only at moments that matter.
The pieces that carry this live in `mobile/src/ui`, and `mobile/README.md` describes them under "How the app feels".

- **Motion has a reason and stays short.**
  A button presses in, a new row or card fades into place, a done mark settles in, each in 150 to 250 ms, from `motion.ts`.
  Anything else that moves, such as a slide, a bounce or a number counting up, is noise; remove it.
- **Reduce Motion stops all of it,** placeholders and spinners included.
  Turn the setting on and walk the screen again: nothing may move, and nothing may vanish that only motion revealed.
- **Haptics come at four moments only:** a plan approved and a finished Workout landing on today's plan are a success, a refused change or form a warning, and a saved form a light tap, all from `haptics.ts`.
  Choosing, toggling and moving around stay silent.
- **A wait never blinks or dead-ends.**
  Nothing shows for the first 300 ms; once shown, a loading state stays at least 500 ms; after 10 seconds it says it is taking longer than usual and offers a way on, and the data fills in by itself.
  Use `Waiting` for this rather than timing it on the screen.
- **A screen without data yet shows its shape.**
  A `Placeholder` laid out like the content keeps the layout still when the content lands; a spinner with words is only for an action, such as connecting.
- **A button that sends something guards itself.**
  Return the promise from `onPress`, so a second tap sends nothing and the button says it is working.
- **A save confirms in place.**
  The new value stays where it is, with a brief check and a light haptic from `useSavedConfirmation`, never a toast.
  The one exception is a Workout moved, swapped, shortened or eased by hand: it applies at once from a drag or a sheet that is gone by then, so there is no place left to confirm it in, and its Undo must stay one tap away.
  It alone uses `showToast` from `src/ui/toast.tsx`, a note at the foot of the screen with Undo for a few seconds.

## Looking at the comparisons

`comparisons/` holds sixteen rendered before and after pairs, drawn as web pages on another product's tokens; the principle in each carries over to a phone screen.
The reference files link to them by filename where the principle comes up.

**Open the image.**
A paragraph about ambiguous spacing describes something you can see in a quarter of a second.
Use the file reading tool on the `.png`.

`references/in-this-repo.md` explains how to check a screen in this repository.

## The check that is not a judgement

Every value on a scale-bearing property comes from the scale.
Arbitrary lengths such as `p-[13px]`, `text-[15px]` and `tracking-[0.12em]` bypass the spacing, type and shape scales.

Fractions and viewport units are fine: `top-1/2`, `max-h-[90vh]` and `grid-cols-[minmax(0,1fr)]` express a relationship no scale could.

Before you write an arbitrary length, check whether the scale already has it.
`min-w-[8rem]` is `min-w-32`, `w-[320px]` is `w-80`, and `text-[0.75rem]` is `text-xs`.
If it genuinely does not, that is a token request.
The one standing exception is text inside an SVG diagram, where sizes are in the drawing's own coordinates.

## Reference code is not exempt

Components lifted from an external source arrive with hardcoded values, because they were written for no design system in particular.
Lifting one means translating it onto these tokens and scales.

**Adopting an arrangement does not mean adopting its primitives.**
Rebuild the controls on the primitives this project uses, because a second library brings a second set of focus, portal and dismissal behaviour.

## Where this comes from

The craft judgements are the ones in _Refactoring UI_ (Adam Wathan and Steve Schoger), narrowed to what still applies once colour lives in tokens.
The book's own material is not reproduced here, and every comparison in `comparisons/` is drawn from scratch.
