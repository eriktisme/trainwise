import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { dayOf } from './rules'

// Told at midnight and whenever the app comes back to the front, which may be on another day.
const subscribe = (onChange: () => void): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const untilMidnight = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = setTimeout(() => {
      onChange()
      untilMidnight()
    }, next.getTime() - now.getTime())
  }
  untilMidnight()
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onChange()
  })
  return () => {
    clearTimeout(timer)
    subscription.remove()
  }
}

const today = () => dayOf(new Date())

/** Today as a calendar day, YYYY-MM-DD, in the phone's time zone, kept current past midnight. */
export const useToday = (): string => useSyncExternalStore(subscribe, today)
