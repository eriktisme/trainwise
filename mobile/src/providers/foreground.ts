import { AppState } from 'react-native'

import { cameBack } from './refresh'

/** Runs `check` each time the app comes back, since a Provider may have stopped accepting TrainWise while it was away. */
export const onForeground = (check: () => void): void => {
  let previous = AppState.currentState
  AppState.addEventListener('change', (next) => {
    if (cameBack(previous, next)) check()
    previous = next
  })
}
