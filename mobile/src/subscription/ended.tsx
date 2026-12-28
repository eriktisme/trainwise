import type { AccessEnded } from '@repo/contracts'
import { useSyncExternalStore } from 'react'
import { AppState, Linking, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import { endedOf, ENTITLEMENT_TABLES, readEntitlement } from './entitlement'

// Access without a renewal ends by the clock, with no Update to say so.
const everyMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, 60_000)
  // A timer stops while the app is in the background.
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onChange()
  })
  return () => {
    clearInterval(timer)
    subscription.remove()
  }
}

/** What ended, once the Athlete's access did, so TrainWise only shows what it holds. */
export const useAccessEnded = (): AccessEnded | undefined => {
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  return useSyncExternalStore(everyMinute, () =>
    held === undefined ? undefined : endedOf(held, new Date())
  )
}

/** Where every way to subscribe again leads: Apple's own list of subscriptions, until the app has a screen of its own (#576). */
export const subscribeAgain = (): void => {
  void Linking.openURL('https://apps.apple.com/account/subscriptions')
}

const WORDS: Readonly<
  Record<AccessEnded, { readonly line: string; readonly button: string }>
> = {
  'subscription ended': {
    line: 'Your subscription has ended. Your training stays here.',
    button: 'Subscribe again',
  },
  'free time ended': {
    line: 'Your free time has ended. Your training stays here.',
    button: 'Subscribe',
  },
}

/** Said at the top of Today and the Coach once access ended: one line and a way back, above everything they still hold. */
export function AccessEndedLine({ ended }: { readonly ended: AccessEnded }) {
  const { line, button } = WORDS[ended]
  return (
    <View testID="subscription-ended" className="gap-1">
      <Text variant="caption">{line}</Text>
      <Button
        testID="subscribe-again"
        variant="plain"
        label={button}
        onPress={subscribeAgain}
      />
    </View>
  )
}
