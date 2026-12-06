# Layout and spacing

## Start with too much

Whitespace is easier to remove than to add. Build it loose, then tighten until it
looks deliberate. Interfaces designed tight-first end up cramped, because nobody
ever goes back and adds room - adding space until something stops looking bad
gets you the minimum, not the right amount.

If you are unsure where to start, start one step further out than feels right:
`p-8` where you were about to write `p-4`. Dense is a legitimate decision - a
data table, a results table - but it is a decision, not a default.

## Every gap comes from the scale

Tailwind's spacing scale is the system. `p-4`, `gap-6`, `space-y-2`. An arbitrary
length - `p-[13px]`, `gap-[7px]`, `ml-[-0.45rem]` - is a value somebody chose by
eye, and the next person will choose a different one for the same job.

Check the scale before writing an arbitrary value. It usually already has it:

| Written by hand                           | On the scale                        |
| ----------------------------------------- | ----------------------------------- |
| `min-w-[8rem]`                            | `min-w-32`                          |
| `min-w-[24rem]`                           | `min-w-96`                          |
| `w-[320px]`                               | `w-80`                              |
| `ml-[-0.45rem]`                           | `-ml-2`                             |
| `top-[50%] left-[50%] translate-x-[-50%]` | `top-1/2 left-1/2 -translate-x-1/2` |

Fractions and viewport units are not off-scale - `max-h-[90vh]`,
`grid-cols-[minmax(0,1fr)]` - because no scale could express them.

**Pick the step by elimination.** Guess the one you think is right, then compare
it against the step on each side. Two of the three will be obviously wrong. If an
outer one wins, re-run the comparison with that as the new middle. The reason this
works at all is that the scale has visible gaps in it; on a scale of every multiple
of four, nothing distinguishes 120 from 124 and the choice stays open forever.

## Ambiguous spacing is the common bug

Spacing is how a reader knows what belongs to what. If the gap between a label
and its value is close to the gap between one row and the next, the grouping is
unreadable, and no amount of styling fixes it.

The rule: **the space inside a group must be visibly smaller than the space
around it.** Not slightly smaller - visibly. One scale step is often not enough;
two usually is.

This is a functional bug, not an aesthetic one. It is the same fault behind "which
label goes with which field", a bullet list whose item gap is smaller than its own
line height, and a heading that looks attached to the paragraph above it.

![Before and after: form groups with 12px inside and 14px between, versus 6px inside and 24px between](../comparisons/spacing-more-around-a-group-than-within-it.png)

## You do not have to fill the screen

A wide viewport is not an instruction to stretch. A form at 1600px wide is worse
than the same form at 640px centred. Give each element the width it needs and let
the rest be empty. If 600px is what the content needs, 600px is the width.

**Think in columns, not width.** When a control wants to stay narrow but the
layout around it is wide, the fix is not to grow the control - it is to move the
supporting content into a column beside it. A hint or an error message next to the
input rather than wrapped under it solves "this feels unbalanced" without breaking
the control's own sizing.

![Before and after: a stretched input with the hint underneath, versus a fixed-width input with the hint in a column beside it](../comparisons/spacing-think-in-columns-not-width.png)

## Grids are a tool, not a starting point

Deciding "12 columns" before knowing what goes in them means fitting content to
an arbitrary rhythm. Size things by what they contain, then align what benefits
from alignment.

A grid is only fluid percentage widths chosen from a constrained set, which makes
it the wrong tool for anything with an optimal fixed size:

- **A rail or sidebar** gets a fixed width sized to its contents; the main area
  flexes and runs whatever grid it needs internally. A percentage width gives you
  a rail that is too wide on a large screen and truncating on a small one.
- **Cards and forms** get a `max-width` and only shrink once the viewport is
  actually narrower than that. Sizing a sign-in card as "six columns, eight at
  medium" produces the absurd result of the card being _wider_ on a medium screen
  than on a large one.
- **Inside a component**, do not use a percentage unless you genuinely want the
  thing to scale.

Do not compromise a component's size until the screen actually forces you to.

## Nothing scales proportionally across breakpoints

Not everything shrinks at the same rate, and treating a narrow layout as a scaled
copy of a wide one is the single most common responsive failure.

**Large things shrink faster than small things.** A `text-4xl` headline that reads
well at 1280 wants roughly `text-xl` at 320, while the body copy beside it barely
moves - so the ratio between them is different at each width, by design. Padding
behaves the same way: a button's padding tightens as the button shrinks rather
than tracking its font size.

Size each breakpoint. Do not scale one.

![Before and after: desktop type and padding carried down to 320px, versus sizes chosen for 320px](../comparisons/responsive-large-things-shrink-faster.png)

Design the narrow width first - see `SKILL.md` - and see `in-this-repo.md` for how
to check it here.
