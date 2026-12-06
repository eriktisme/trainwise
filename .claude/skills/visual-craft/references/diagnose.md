# Diagnosing a screen that is already built

Use this when the task is _improve this_, not _build this_.

Nobody reports a visual defect precisely. What arrives is "looks off", "feels
cheap", "it's cluttered", "something's not right" - and occasionally nothing at
all, because the person reviewing it on a laptop could not name what bothered
them. Each of those maps onto a small number of specific, mechanical faults.

Work down the table. It is ordered: the first four rows account for most of the
damage, and hierarchy accounts for most of those.

## Hierarchy

| Symptom                                                     | What is actually wrong                                   | Fix                                                                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Noisy, chaotic, a wall of content, nothing draws the eye    | No hierarchy - everything carries equal weight           | De-emphasise the secondary and tertiary content. Do not amplify the primary                                       |
| One element will not stand out whatever you do to it        | Its neighbours are competing with it                     | Soften the competitors: mute the inactive destinations, drop the rail's fill so the content sits forward          |
| Primary content too big **and** secondary content too small | Font size doing all the hierarchy work                   | Move the emphasis to weight and `text-muted`; pull both sizes back toward the middle of the scale                 |
| Page title dominates a screen it is not the point of        | An `h1` styled as an `h1`                                | Section titles are usually labels. `text-base` is fine. Sometimes it should be visually hidden                    |
| Reads like a database dump - `Name:`, `Plan:`, `Renews:`    | Naive label/value pairs give every field the same weight | Drop labels the format already implies, fold the rest into the value, make what survives visibly secondary        |
| A red button for something that is not the main action      | Styled by semantics instead of by hierarchy              | Destructive gets tertiary treatment until the user asks for it; it becomes primary inside the confirmation dialog |
| Two solid buttons side by side                              | Neither is primary                                       | One primary per screen. The rest are outlined, or look like a link                                                |
| An icon beside text shouts louder than the text             | Solid icons cover more surface than glyphs do            | Lower the icon's contrast - the muted foreground, not the full one                                                |
| A hairline is either invisible or harsh, nothing in between | Trying to solve a weight problem with colour             | Keep the softer token and go to 2px. Add weight to fix low contrast; reduce contrast to fix excess weight         |

## Spacing and layout

| Symptom                                                     | What is actually wrong                               | Fix                                                                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Which label goes with which field? Which heading owns this? | Equal spacing inside and between groups              | Visibly more space around a group than within it. One scale step is rarely enough; two usually is                |
| Cramped, claustrophobic                                     | Space was _added_ until it stopped looking bad       | Start again with far too much and remove                                                                         |
| Busy, boxed in, over-compartmentalised                      | Too many borders                                     | A different surface, or a shadow if the planes genuinely differ, or just more space. Never a border _and_ a fill |
| Spread thin across a huge viewport                          | Filling the screen because the screen is there       | Only the width the content needs. Or split into columns rather than stretching                                   |
| A narrow control looks lost in a wide layout                | Stretching the control to balance the space          | Keep its width; move the hint or error into a column beside it                                                   |
| A button spans the full width of its card or form           | A flex column's default `align-items: stretch`       | `self-start` on the button, unless full width is the decision, as on a phone sheet                               |
| A rail is too wide on large screens and truncates on small  | A percentage width taken from a grid                 | Fixed width for the rail, sized to its contents; the main area flexes                                            |
| A headline is enormous at 320px                             | Desktop sizes carried down proportionally            | Size each breakpoint. Large things shrink faster than small ones                                                 |
| The page scrolls sideways                                   | A fixed width, a long unbroken value, or an overflow | This is not a judgement call - measure it in a browser. See `in-this-repo.md`                                    |

## Text

| Symptom                                        | What is actually wrong                            | Fix                                                |
| ---------------------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| Two sizes on one line look misaligned          | Vertically centred                                | `items-baseline`                                   |
| A paragraph is exhausting to read              | Line length past ~75 characters                   | `max-w-prose`, or a column                         |
| An all-caps label is hard to read              | Default tracking is set for mixed case            | `tracking-wide`. Never an arbitrary `tracking-[…]` |
| A heading looks loose                          | Body tracking carried up to a display size        | `tracking-tight`                                   |
| Every link is coloured and the screen is noise | Prose link styling used in a link-dense interface | Weight, or an underline on hover                   |
| Long centred paragraphs are hard to read       | Centring past two or three lines                  | Left-align, or rewrite shorter so centring works   |
| Numeric columns are hard to compare            | Left-aligned numbers                              | Right-align them, and use tabular figures          |

## Depth, images and finish

| Symptom                                               | What is actually wrong                                          | Fix                                                                                                          |
| ----------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Flat and undifferentiated in the dark theme only      | Elevation expressed as shadow, which a dark ground eats         | Express it as surface: raised is a step lighter, usually plus a hairline. See `depth.md`                     |
| A card is heavier than the menu opening out of it     | The shadow was chosen for looks, not for the z-axis             | The scale is a ranking: flush → card → popover → dialog                                                      |
| A card looks like a sticker                           | A single hand-rolled `box-shadow`                               | The system's shadow steps. Real shadows are two shadows, and the scale already does that                     |
| Avatars and thumbnails lose their edges               | The upload's background matches the surface behind it           | An _inset_ ring - `inset 0 0 0 1px` - not a border, which clashes with the image's own colours               |
| User uploads wreck the grid                           | Shown at their intrinsic aspect ratio                           | Fixed container, `object-cover`, crop the overflow                                                           |
| A headline over a photo is unreadable for some photos | The image is too dynamic, not the text                          | An overlay, a gradient, or lowered contrast plus a tint - applied to every image, not the good one           |
| Large icons look chunky and detail-starved            | Icons drawn at 16-24px, scaled up                               | Do not scale. Put the icon at its own size inside a filled circle                                            |
| Flat, plain, nothing wrong but nothing right          | No accents anywhere                                             | An accent border on a card, an alert or the active destination, using the token for the _meaning_            |
| Feels unfinished, prototype-y                         | Browser defaults everywhere                                     | Icon bullets, an accent border instead of a blockquote indent, a filled table header instead of a rule       |
| Blank for a new user                                  | The empty state was an afterthought                             | The two empty states are different things. See `finishing.md`                                                |
| A component looks generic                             | An inherited mental picture of that component, not a constraint | Break the box where the decision matters: cards instead of radios, a dropdown with sections and descriptions |
| Elements look pasted onto the page                    | Everything sits in its own rectangle                            | Overlap: a negative margin so something straddles two backgrounds or breaks its parent's edge                |

## Colour symptoms route somewhere else

Three complaints look like craft problems and are not yours to fix here, because
colour is closed (`SKILL.md` says why):

| Symptom                                                    | Where it goes                                                                  |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Text on a coloured panel looks faded, dull or disabled     | A token request. Muted-grey or translucent-white on a fill is never the answer |
| Two things need to be distinguishable and no token does it | A token request. State the gap in words; use the nearest token meanwhile       |
| A pair does not clear the contrast check                   | Fix the token. Never move the threshold                                        |

State the gap in words in the proposal - "wants one step lighter than `--card`" -
and keep working. Do not mix a shade to get past it.
