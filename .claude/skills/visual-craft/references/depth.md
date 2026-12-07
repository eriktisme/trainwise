# Creating depth

## First: does this system express depth as shadow, or as surface?

Ask before reaching for either. A design system expresses elevation one of two
ways, and using the wrong one is not a style slip - it produces hierarchy that
exists in one theme and vanishes in the other.

- **Shadow.** A raised thing casts one. Reads well on a light ground, and reads
  as almost nothing on a dark one.
- **Surface.** A raised thing sits on a lighter fill, a recessed thing on a
  darker one. Works identically in both themes, which is why systems that ship a
  dark theme tend to land here.

The Quiet system uses surface: `surface`, and in a sheet `sheet` and
`sheet-raised`, each a step lighter in dark, with a hairline `border` where the
step is thin. Do not mix them: an interface where some separations are shadows and
others are surface steps has no consistent notion of what is on top.

![Before and after: a card on a dark ground separated by a shadow that is invisible, versus a lighter surface with a hairline](../comparisons/depth-dark-theme-is-surface-not-shadow.png)

**Raised means lighter, in both themes.** What changes between them is how much
work the shadow can do: on a dark ground it does almost none, so the lightness
step carries the cue alone. That step is thin - two adjacent rungs of a grey ramp
are typically under 1.3:1 - which is why a raised dark surface usually needs a
hairline border as well.

Do not answer that by pushing the surface further up the ramp. Every step you take
squeezes the text sitting on it, and the tertiary tier is the first thing to fail.

If the system is surface-based, most of what follows is background reading - the
section on separating without a border is the part that applies.

## One light source, from above

Every shadow on the screen falls the same way, because there is one imaginary
light and it is above the viewport. A raised element has a shadow below it; a
recessed one - a pressed button, an inset well - has a shadow at its top edge.
Mixing directions makes a screen feel broken in a way people cannot name.

## Shadows mean elevation, and elevation means importance

The shadow scale is a ranking, not decoration:

- No shadow - flush with the page.
- Small - a card, slightly raised.
- Medium - a dropdown or popover, floating above content.
- Large - a dialog, above everything.

Choose by asking **where on the z-axis does this sit**, never _what shadow looks
nice_. Two elements at the same level in the hierarchy get the same shadow. If a
card has a bigger shadow than the dropdown opening from it, the screen is lying
about what is on top.

![Before and after: a card casting a heavier shadow than its own menu, versus the correct ladder](../comparisons/depth-elevation-is-a-ranking.png)

Elevation is also available as a transition. Shrinking a button's shadow on
`:active` makes it feel pressed; growing a row's shadow as it is picked up for
drag-to-reorder says "this is now above its siblings" and doubles as the drag
affordance itself.

## Real shadows are two shadows

A single blurred shadow reads as fake. Physical shadows have two parts:

- a **cast** shadow - larger, softer, bigger offset and blur, thrown behind the
  object by direct light;
- a **contact** shadow - tighter and sharper, the area directly underneath that
  even ambient light cannot reach. This is what keeps the object's edges defined.

The two must differ substantially in offset and blur or the effect is invisible.
And which of them is darker changes with elevation: at rest the contact shadow is
the darker of the two, and as the object lifts it fades out - lift something off a
desk and the tight dark shadow under it is the first thing to go.

Tailwind's `shadow-*` scale already does all of this. Hand-rolling a single
`box-shadow` is how a card ends up looking like a sticker.

## Overlap to create layers

An avatar breaking across a card's edge, a button straddling the boundary between
a hero and the content below - overlap is the strongest depth cue there is, and
the cheapest: it costs a negative margin and a `z-index`.

It works at component scale too. Pulling carousel arrows outside the slide, or
letting a panel extend past its parent on both sides, is the fix for "everything
looks pasted onto the page in its own rectangle".

When two images overlap, give the upper one a border in the **page background
colour** - an invisible border that guarantees a gap, so the two images never
clash edge to edge.

## Shadows are not the only way to separate

Before adding a shadow, ask whether the separation is needed at all - see
`finishing.md` on borders. Often a different background or more space does the
job with less visual weight.

Colour separates on its own: lighter reads as closer, darker as further away. A
card on a muted page comes forward; a well on a plain page recedes. Neither needs
a shadow.

## Whichever it is, the values are not yours to invent

A shadow or a surface step you want that the system does not have is a
token request. A hand-rolled `box-shadow`, or a fill mixed to sit
"between" two existing surfaces, is a second elevation ladder growing beside the
first - and nothing will tell you it happened.

See `in-this-repo.md` for where tokens live.
