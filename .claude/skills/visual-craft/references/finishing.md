# Finishing touches

The difference between an interface that works and one somebody thought about.

## Empty states are not an edge case

They are the first thing a new user sees, and the most commonly skipped. There are
two different empty states and confusing them is how someone concludes the product
is broken:

- **Nothing has happened yet.** This is onboarding. Say what will appear here,
  and give them the action that makes it appear.
- **Nothing matched.** This is a filter result. Say what was searched for and
  offer a way to clear it.

A single "No results" serves neither.

**Hide the controls that have nothing to act on.** A search field, a filter, a
sort, a tab strip and a bulk-action bar are all noise above an empty list, and a
row of disabled buttons for records that do not exist reads as a product that is
broken rather than one that is new. The first-run screen should carry one action:
the one that creates the first thing.

![Before and after: a search box and filter above the words "No results", versus a first-run state that says what will appear and offers the action that creates it](../comparisons/finishing-two-different-empty-states.png)

Also design: **one item** (many layouts look wrong with one row), **the loading
state** - and whether it holds layout or makes the page jump - and **failure**,
with what the person does about it.

## Use fewer borders

A border is the heaviest way to separate two things, and a screen full of them
looks like a spreadsheet. Before adding one, try:

- **A different background.** A muted fill separates a rail from content
  without a line.
- **A shadow**, if the two things are genuinely on different planes.
- **More space.** Usually enough on its own, and always the cheapest. The best way
  to create separation between two elements is, more often than not, to separate
  them.

And where you already have both a border and a background change, drop the border

- it is doing nothing the fill was not already doing.

Borders earn their place in dense data - a table's rows - where space is not
available. They also stay wherever a border is what _identifies a control_: an
input's outline, a checkbox's edge. That is a different job with a different
threshold, and an accessibility review owns it.

![Before and after: every row in its own bordered box, versus a filled header and hairline rules inside one container](../comparisons/finishing-use-fewer-borders.png)

## Supercharge the defaults

Browser defaults are a starting point nobody chose. Bullets can be icons or
coloured markers. A blockquote can be an accent border rather than an indent. A
table's header can be a background rather than a rule. Checkboxes and radios can
be the product's own. Small, cheap, and they are most of what makes an interface
feel considered.

## Break the default component shape

A component looks generic because of an inherited mental picture of that
component, not because of a constraint. The box is usually just a box.

- **A dropdown** is a floating panel. It can have sections, columns, an icon and a
  description per item, a badge on the new one.
- **A table's columns** do not each have to hold one field. Merging a
  non-sortable column into the one beside it - a name over a role, an amount over
  what it is for - creates hierarchy inside a row that otherwise has none.
- **A radio group** whose choice is central to the screen should be selectable
  cards showing what actually differs, not a stack of circles that hides it.

Break the box where the decision matters. Everywhere else the box is fine, and
inventing a shape for a control people already know how to use costs more than it
returns.

![Before and after: three radio circles labelled None, Linear and Exponential, versus selectable cards that say what each policy does](../comparisons/finishing-break-the-default-shape.png)

## Accent borders

A 2-4px coloured edge on a card, an alert, a nav item, or the top of the page.
Almost free, and it adds colour and hierarchy at once. Use the semantic token for
the meaning - a warning's accent is the warning token, not "some orange".

## Decorate backgrounds

A section that needs to feel distinct from the one above it can take a subtly
different background rather than a divider. Keep it subtle: a background people
notice is a background that competes. It does not have to cover the whole section
either - running a tint or a shape along one edge is usually enough.

## The last check

Look at it at 320px with the longest content it can hold - not the content the
page happens to hold today. A layout breaks at its longest value, and a review
done on a laptop against a convenient sample will not find it.

See `in-this-repo.md` for how that is measured here.
