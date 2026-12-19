import * as Sentry from '@sentry/react-native'
import { useNavigationContainerRef } from 'expo-router'
import { useSyncExternalStore } from 'react'

import { SCREEN_CONTEXT } from '@/crash-reports/scrub'

import { tellScreen } from './posthog'
import { fromOf, screenOf } from './screens'

const nothing = () => undefined

/**
 * Tells PostHog and Sentry of each screen as it opens, by its route pattern and, for a Progress section, how it was reached. The
 * navigation state lives outside React, so this follows it as a store.
 */
export const useScreenViews = (): void => {
  const navigation = useNavigationContainerRef()
  useSyncExternalStore(
    () =>
      navigation.addListener('state', ({ data }) => {
        const screen = screenOf(data.state)
        if (screen === undefined) return
        // A crash report names its screen whatever the Athlete answered, since a pattern holds no ID.
        Sentry.setContext(SCREEN_CONTEXT, { pattern: screen })
        tellScreen(screen, fromOf(data.state))
      }),
    nothing
  )
}
