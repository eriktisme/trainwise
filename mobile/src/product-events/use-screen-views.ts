import { useNavigationContainerRef } from 'expo-router'
import { useSyncExternalStore } from 'react'

import { tellScreen } from './posthog'
import { fromOf, screenOf } from './screens'

const nothing = () => undefined

/**
 * Tells PostHog of each screen as it opens, by its route pattern and, for a Progress section, how it was reached. The
 * navigation state lives outside React, so this follows it as a store.
 */
export const useScreenViews = (): void => {
  const navigation = useNavigationContainerRef()
  useSyncExternalStore(
    () =>
      navigation.addListener('state', ({ data }) => {
        const screen = screenOf(data.state)
        if (screen !== undefined) tellScreen(screen, fromOf(data.state))
      }),
    nothing
  )
}
