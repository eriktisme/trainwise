/*
 * Whether this phone acts as if it had no signal, so an end-to-end flow can
 * make a change offline and see it reach TrainWise once signal is back, as
 * the simulator's network cannot be turned off. Development builds only,
 * set from the Try a change screen; it lasts until the app restarts.
 */
let offline = false

export const actOffline = (on: boolean): void => {
  offline = on
}

/** True while a development build acts as if it had no signal. */
export const testOffline = (): boolean => __DEV__ && offline
