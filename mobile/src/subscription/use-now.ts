import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { thisMinute } from './trial'

let now = thisMinute(new Date())

// Kept as one Date for a minute, so the paywall only redraws when it turns.
const read = (): Date => {
  const next = thisMinute(new Date())
  if (next.getTime() !== now.getTime()) now = next
  return now
}

const subscribe = (onChange: () => void) => {
  const timer = setInterval(onChange, 60_000)
  // A timer stops while the app is in the background, so check again when it returns.
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onChange()
  })
  return () => {
    clearInterval(timer)
    subscription.remove()
  }
}

/** The time now, to the minute, which moves on while the screen is open. */
export const useNow = (): Date => useSyncExternalStore(subscribe, read)
