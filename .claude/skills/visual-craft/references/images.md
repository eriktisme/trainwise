# Working with images

## Everything has an intended size

An icon drawn at 16px scaled to 48px looks thin and wrong. A screenshot scaled up
is blurry; scaled down, its text is unreadable. Assets have a size they were made
for, and stretching past it is visible even to people who cannot say why.

If you need a bigger icon, use a bigger icon - or put the small one inside a
shape that gives it presence: a coloured circle, a bordered square.

The same fault has a different shape for each kind of asset:

- **Screenshots.** Never shrink a full desktop capture. Capture a narrower
  viewport, crop to the one region the reader needs, or draw a simplified
  illustration of the interface.
- **A logo as a favicon.** Detailed artwork turns to mush at 16px. It wants a
  simplified mark redrawn at the target size, not a downscale.

## Text over an image needs contrast that always holds

The photo in the mockup is not the photo in production. The problem is the image,
not the text: a photograph has bright and dark regions, so no single text colour
works across all of it. Reduce the image's dynamics rather than fighting it.

- A semi-transparent overlay between image and text.
- A gradient, dark at the text end, transparent at the other. Cheaper visually
  than a flat overlay because the image survives.
- Lowering the image's contrast and raising its brightness to compensate, then
  tinting it.
- A `text-shadow` used as a glow - large blur, no offset. Preserves the most of
  the original photograph, and the least reliable of the four when the image is
  genuinely busy.

Whichever you choose, it applies to every image, not the good one.

## Defend against user-uploaded content

Anything a user supplies is the wrong aspect ratio, sometimes enormous, sometimes
missing, and occasionally a white square on a white background.

- Fix the container's dimensions and use `object-cover`. Never let the image set
  the layout.
- Give it a background so a transparent PNG has something to sit on.
- Add a subtle **inset** ring - `inset 0 0 0 1px` at low alpha - so a
  white-on-white image still has a boundary. An inset ring, not a border: a border
  sits outside the image and clashes with whatever colours the image happens to
  carry, where the ring reads as part of it and nobody notices it is there.
- Have a fallback for missing. Initials in a coloured square beat a broken icon.

The component library already has an avatar primitive that does all four; use it
rather than a bare `<img>`.

![Before and after: a white logo dissolving into the page, a panoramic upload setting the layout, and a missing image as a broken icon - versus a fixed container, an inset ring and an initials fallback](../comparisons/images-defend-against-the-content.png)

## Icons

Use one icon set. Mixing sets is visible immediately: stroke widths differ,
optical sizes differ, and the corners are rounded differently. If a needed icon is
missing from the set, that is worth raising - it is not worth a second set.

Solid icons carry more visual weight than the text beside them; `hierarchy.md` has
what to do about that.

## Photographs

A good design does not survive bad photography. Use a photographer or good stock,
and do not design against placeholders on the assumption that something will be
shot later - the layout you build around a perfect square rarely holds the picture
that actually arrives.
