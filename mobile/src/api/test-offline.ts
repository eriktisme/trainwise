/*
 * Whether this phone acts as if it had no connection, or as if TrainWise
 * never answered, so an end-to-end flow can show both, as the simulator's
 * network cannot be turned off. Development builds only, set from the Try a
 * change screen; it lasts until the app restarts.
 */
let offline = false
let silentUrl: string | undefined

export const actOffline = (on: boolean): void => {
  offline = on
}

/** Sends every request to `url`, a host that takes a connection and never answers, or to TrainWise again without one. */
export const actUnreachable = (url: string | undefined): void => {
  silentUrl = url
}

/** True while a development build acts as if it had no connection. */
export const testOffline = (): boolean => __DEV__ && offline

/** Where a development build sends its requests instead of to TrainWise, if anywhere. */
export const testApiUrl = (): string | undefined =>
  __DEV__ ? silentUrl : undefined
