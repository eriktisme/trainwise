# In this repo

The local mechanisms behind the checks, in the terms this repository uses for them.

## Where colour lives

`packages/brand/src/quiet.css` holds every real colour value, as Tailwind theme tokens that Uniwind compiles for React Native.
Components name those tokens through `className`, such as `bg-background` or `text-muted`.

Nothing checks contrast automatically.
When a screen starts drawing one token on another, measure the pair against WCAG AA in both the light and the dark theme.

Nothing fails the build when someone writes a raw colour in a component.
That rule holds only because you follow it and a reviewer looks for it.

## Asking for a token

Use the nearest existing token and say what you wanted in words, such as "wants one step lighter than the card surface".
Then raise it in the pull request, and keep working.
A new colour goes in `quiet.css`, with its pairs measured in both themes.

## Checking a small phone

There is no automated layout test.
Run the app on the smallest simulator you support, an iPhone SE or a 320-point-wide Android device, with the longest content the screen can hold, in light and with the largest accessibility text size, and look at it once in dark.
Take a screenshot with `xcrun simctl io booted screenshot` and look at it, rather than trusting a class name.

## The comparisons

`comparisons/` holds the before and after images the other reference files link to.
They were drawn for a web product, so read them for the principle, not the exact values.
