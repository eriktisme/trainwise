# Designing text

## Use the scale

A type scale exists so that font size stops being a decision. `text-xs`,
`text-sm`, `text-base`, `text-lg`, and up. `text-[15px]` is somebody splitting the
difference because neither neighbour felt right - which is a hierarchy problem,
not a sizing problem.

Sizes are `rem`, never `em`. `em` is relative to the current font size, so a
`0.875em` inside a `1.25em` parent computes to something no scale contains - and
the deeper it nests the further it drifts. The scale silently stops existing, and
nothing reports it. (Line _length_ is the exception below, and it is a deliberate
one.)

## Line length has a ceiling

Somewhere around 45-75 characters. Past that, the eye loses the line on the way
back. `max-w-prose` exists for this. A paragraph spanning a 1400px viewport is
unreadable regardless of how good the type is.

The ceiling applies to the paragraph, not to its container - a wide section with a
narrower column of prose inside it reads better than either extreme, and mixed
widths in one content area look more considered rather than less.

## Line height is proportional, not fixed

Small text needs proportionally more line height than large text - and wide
measures need more than narrow ones. A single `leading-relaxed` applied to both a
heading and body copy will be too loose on one and too tight on the other.
Headings can go as tight as `leading-tight`.

## Align on the baseline

When two different font sizes sit on the same line - a value and its unit, a name
and a timestamp, a card heading and the "See all" beside it - align them on their
baseline, not their centres. Centre alignment makes the smaller one look like it
is floating, and it is most visible precisely when the two sizes are close.

`items-baseline`, not `items-center`.

![Before and after: a stat and its unit centred versus baseline-aligned](../comparisons/text-align-on-the-baseline.png)

## Letter-spacing is almost never yours

Type is spaced by its designer for its intended size. The two cases where you
adjust it:

- **Large headings**, which are set for body copy and look loose when scaled up.
  `tracking-tight` on a `text-4xl` heading. This does not run in reverse: a
  display face does not become legible at small sizes because you loosened it.
- **Upper-case runs.** Lower-case letters vary in shape - ascenders, descenders,
  x-height - which is what makes them scannable. Caps are uniform blocks, so
  default tracking crowds them.

Both have utilities. `tracking-tight`, `tracking-wide`, `tracking-wider`. An
arbitrary `tracking-[0.12em]` is a value chosen by eye, and the evidence in this
repo is that the next person chooses `0.14em` for the same thing.

## Alignment carries meaning

- **Centre only what is short.** Past two or three lines, centring costs the
  reader the left edge they return to. Left-align it, or rewrite the copy short
  enough that centring works.
- **Right-align numeric columns**, and use tabular figures, so the digits line up
  and two values can be compared without reading them.
- **Do not justify.** Without hyphenation it opens rivers of whitespace through
  the paragraph, and hyphenation in a UI is its own problem.

## Not every link needs to be blue

Inside a body of prose, yes. In a UI where most text is already interactive,
colouring every link produces a screen of noise. Weight, or an underline on
hover, is often enough - as long as the affordance is discoverable.

## In this repo

The type scale lives in `packages/brand/src/quiet.css`, as `text-xs` to `text-4xl`, each
size with its line height, and Tailwind's own sizes are cleared. If a size you
want is not there, that is a token request.
