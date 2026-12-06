# Hierarchy

The single highest-leverage thing about a screen. Most interfaces that "look
wrong" are hierarchically wrong, not badly styled. Everything on screen sits in a
pyramid - primary, secondary, tertiary - and when everything competes the screen
reads as noise. This is what makes a design look _designed_; styling is not.

## The check

Write down the elements on the screen in the order they matter to the person
using it. Now look at the screen and write them down in the order they grab
attention. Fix any difference.

## Levers, cheapest first

Reach for these in order. The first two are almost always enough.

1. **Colour** - a muted foreground for supporting text, the full foreground for
   the thing that matters. This repo gives you `text-muted-foreground` and
   `text-foreground`; that pair does most hierarchy work on its own.
2. **Weight** - `font-medium` or `font-semibold` on the primary, normal on the
   rest.
3. **Size** - the crudest lever, and the one people reach for first. A screen
   where hierarchy is carried entirely by font size ends up with a heading nobody
   asked for.

**Size is not everything, and leaning on it fails in both directions at once**:
the primary ends up too big _and_ the secondary too small, so the two loudest
things tie. Pull both back toward the middle of the scale and let weight and
colour do the ranking.

![Before and after: hierarchy carried by font size versus by weight and muted colour](../comparisons/hierarchy-size-not-everything.png)

**Three text colours, and no more.** Full foreground for primary, muted for
secondary, and - where a screen genuinely needs a third tier - the quietest token
that still clears the contrast check. There is no fourth. A screen that wants
one is a screen with too many tiers, not too few tokens.

## Emphasise by de-emphasising

When something is not standing out enough, the instinct is to make it bigger or
bolder. Usually the fix is to make everything around it quieter. A screen where
five things shout has no hierarchy at all - it just has five loud things.

The test: if you have added everything you can think of to the primary element and
it still will not stand out, the problem was never the primary element. Fade the
inactive destinations. Drop the rail's fill so the content sits forward.

![Before and after: a nav rail competing with the content, versus the same content with the rail muted](../comparisons/hierarchy-emphasise-by-de-emphasising.png)

## Semantic importance is not visual importance

The most semantically important element is often not the one that should be
loudest. A page's `<h1>` may be the smallest text on the screen if the data below
it is what the reader came for. Use the heading level the document needs and
style it for the attention it deserves; they are two separate decisions.

Section titles in particular are usually _labels_, not headlines. `text-base` is
fine for one. Occasionally the right answer is to hide it visually altogether,
because the content already says what it is.

## Actions have three tiers, not one

- **Primary** - one per screen, ideally. Solid, high contrast.
- **Secondary** - outlined or muted fill.
- **Tertiary** - looks like a link, or nothing at all until hover.

A destructive action is not automatically primary. Style by **hierarchy, not by
semantics**: "Delete" is usually tertiary until the user has asked for it, at which
point it becomes a solid `destructive` button inside the dialog - where it
genuinely is the primary action. Two solid buttons side by side means neither is
primary.

![Before and after: three solid buttons versus primary, secondary and a tertiary destructive action](../comparisons/hierarchy-three-tiers-of-action.png)

## Balance weight against contrast

Visual weight and contrast are two ways of buying the same attention, and they
trade against each other.

A solid icon covers far more surface than the glyphs beside it, so at the same
colour it out-shouts the label it is only meant to accompany - soften it to the
muted foreground and the pair reads as one thing.

It runs the other way too. When a hairline is invisible in a soft token but harsh
in the next one up, the problem is weight, not colour: keep the soft token and go
to 2px. **Add weight to fix something too faint; reduce contrast to fix something
too heavy.**

![Before and after: solid icons at full foreground versus the same icons muted](../comparisons/hierarchy-balance-weight-against-contrast.png)

## Never grey text on a coloured fill

Grey on white works because it _reduces contrast against white_. The same grey on
a coloured fill is a neutral sitting on a hue, and it reads as dirty rather than
quiet. White at reduced opacity is worse: it reads as disabled, and lets the fill
show through the glyphs.

On a fill there is one foreground token. Use it at full strength and carry the
tiers with weight, size and case instead. If a second colour on that fill is
genuinely needed, that is a token request - never a shade you mix.

![Before and after: muted-grey and translucent-white text on a destructive fill, versus one foreground token with tiers carried by weight](../comparisons/hierarchy-never-grey-text-on-a-coloured-fill.png)

## Labels are a last resort

A label above a value costs a line, some attention, and a decision about how it
should look - and it often repeats what the surroundings already say. Worse,
`label: value` gives every field on the screen identical weight, which is how a
detail panel ends up reading like a database dump.

Before adding one, ask what a reader would misunderstand without it. If the
answer is nothing, delete it. Formatting usually carries the meaning: `€1,240` is
obviously an amount, `3 Sep 2026` is obviously a date, and a workspace's name
inside an workspace switcher is obviously a workspace.

Where the label carries real information, **fold it into the value** - "12 of 25
seats used", not "Seats used: 12". When one genuinely earns its place as a label,
make it quieter than the value it names; that is the whole point of it.

The exception is a specification sheet, where people scan _for the label_ to find
the row they want. There, emphasise the label instead.

![Before and after: a label-colon-value list versus formatted values with the labels folded in](../comparisons/hierarchy-labels-are-a-last-resort.png)

### The common failure

The same small label gets built independently on each screen that needs one,
because nobody named the pattern. Each author picks a size, a weight and a
letter-spacing by eye, and the copies diverge by amounts too small to notice
until two of them share a screen. Name it once, as a component, or delete it.
