let send: (error: unknown) => void = () => undefined

/** Has `reportError` hand each error to `to`; the app gives it Sentry's `captureException` as it starts. */
export const reportErrorsTo = (to: (error: unknown) => void): void => {
  send = to
}

/** Reports a caught error, from logic a spec runs without Sentry's native code. */
export const reportError = (error: unknown): void => send(error)
