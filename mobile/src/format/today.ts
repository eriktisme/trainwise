import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

const midnight = (at: Date) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate())

let today = midnight(new Date())

// Kept as one Date until the day turns, so a screen only redraws when it does.
const read = (): Date => {
  const now = midnight(new Date())
  if (now.getTime() !== today.getTime()) today = now
  return today
}

const subscribe = (onChange: () => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = setTimeout(() => {
      onChange()
      schedule()
    }, next.getTime() - now.getTime())
  }
  schedule()
  // A timer stops while the app is in the background, so check again when it returns.
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onChange()
  })
  return () => {
    clearTimeout(timer)
    subscription.remove()
  }
}

/** Midnight at the start of today in the phone's time zone, which moves on when the day does. */
export const useToday = (): Date => useSyncExternalStore(subscribe, read)
