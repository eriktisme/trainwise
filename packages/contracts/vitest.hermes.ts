/*
 * The app runs this package's code on Hermes, as mobile/vitest.hermes.ts
 * guards its own. Hermes has no Array's toSorted, toReversed,
 * toSpliced or with, while Node has them all. Taken away here, a spec fails on
 * code that would throw on the phone, where the error goes to Sentry and the
 * Athlete only sees nothing happen.
 */
for (const method of ['toSorted', 'toReversed', 'toSpliced', 'with'])
  Reflect.deleteProperty(Array.prototype, method)
