# Diagrams and data

A diagram in a README and a table of numbers are read like a screen.
A reader decides whether to believe a page by looking at them.

## Draw the mechanism

Draw what actually moves, in the order it moves.
A row of boxes that could describe any system says nothing about this one.
If removing a box would not change the argument, remove it.

In a README, draw a Mermaid block with no colours or `classDef`, so GitHub renders it in both themes.

## One accent per figure

Use the accent on the one part the figure is about.
If three things are accented, nothing is.

## A failure must survive without colour

A failed part is dashed as well as red, because some readers cannot tell the difference by colour alone.
In Mermaid, which has no red here, the dashed edge `-.->` and its label carry the failure alone.
Write what happens on the edge, such as "publish fails", and not just that something broke.
State colour means state: never use red, amber or green to make something stand out.

## Numbers carry their conditions

A bare number is an assertion.
Keep the conditions close enough to read together: the load, the machine, how long it ran, and which percentile.
Set numbers in the app with `tabular-nums` so digits line up, and right-align columns of numbers.
Show units every time, and keep the same unit down a column.

## A chart earns its place

A table is the right answer when a reader will compare a handful of exact values.
Use a chart when the shape is the finding, such as a knee in a latency curve.
Label lines directly instead of using a legend, and do not start a bar chart's axis above zero.

## Label an illustration

A figure can be illustrative rather than measured, and it must say so in its caption.
Readers should never have to work out whether a number was observed.

See `SKILL.md` for the six general checks, which apply here too.
