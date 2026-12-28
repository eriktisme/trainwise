import type { AccessEnded } from '@repo/contracts'
import { Linking, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import { ENTITLEMENT_TABLES, readEnded } from './entitlement'

/** What ended, once the Athlete's access did, so TrainWise only shows what it holds. */
export const useAccessEnded = (): AccessEnded | undefined => {
  // Read again each day, as access without a renewal ends on its own.
  useToday()
  return useLiveQuery(readEnded, ENTITLEMENT_TABLES)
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
