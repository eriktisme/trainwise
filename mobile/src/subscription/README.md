# The subscription in the app

TrainWise is free for 14 days and paid after that.
An athlete is asked once it can show them something of their own: when they accept their first Season Plan.

Apple takes the payment, through RevenueCat's SDK.
What the phone hears from Apple only says that something was bought; the plan is accepted once TrainWise itself confirms access, which the app asks TrainWise to look up right after a purchase, and otherwise arrives with an Update.
If that takes a while the athlete can leave the screen, or close the app, and the plan is still accepted when it comes.

## Who the store knows

RevenueCat knows an athlete by TrainWise's own ID and nothing else, so nobody is ever an anonymous customer.
Signing out therefore leaves the SDK as it is, and the next person to sign in replaces the last one before anything can be bought.

## Opening the paywall

`Paywall` takes where its link back leads.
`/subscribe?from=Today` opens it from any screen and goes back there, with no plan to accept.
Accept on a first Season Plan names its Draft instead, which is accepted once access arrives.

## The waitlist's first year

Someone who joined the waitlist before launch sees one offer instead of a choice of plans: a cheaper first year.
Apple sells it only through a code, so the button opens the App Store with the code filled in, and the app learns what happened there by looking when the athlete is back, or when it next opens.
Until it finds a subscription it says it has not seen one, never that nothing was paid.
Which prices an athlete sees is TrainWise's answer, asked each time the screen opens; without one the screen shows no prices, rather than a higher one than they were promised.
Apple does not say what a code costs, so the price comes from a promotional offer that nobody can buy, `waitlist_first_year`, which must cost the same.

## Changing, cancelling and refunds

The Subscription screen shows what TrainWise last said, and leaves everything else to the store it was bought in, because only the store can change what it bills.
Its words for each state are in `summary.ts`, and the gallery shows them all.

## Buying on the simulator

A development build buys from the fake RevenueCat that comes with `pnpm env:start backend`, whichever key is set.
The prices and Apple's sheet come from `mobile/TrainWise.storekit`, a stand-in for the App Store.
Give it to a simulator that has the app installed, by the simulator's ID:

```bash
pnpm --filter mobile storekit <udid>
```

The simulator keeps it until the app is uninstalled.
It cannot redeem a code: `maestro/waitlist-offer.yaml` starts the trial at the fake instead, as if the App Store had.
`POST /v1/_fake/trial` at the fake starts a trial without it, for whoever is signed in to the app, and `POST /v1/_fake/subscription` puts theirs in any state, such as cancelled.

## Owner choices

- The trial's reminder comes three days before the trial ends, so a full day is left before the last day to cancel (`REMIND_DAYS_BEFORE`).

## The SDK's version

`react-native-purchases` stays at version 11 while the app installs its native code with CocoaPods, because later versions come only through Swift Package Manager.
