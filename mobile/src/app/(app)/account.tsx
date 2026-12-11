import { useAuth } from '@clerk/expo'
import { router } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useHevy } from '@/providers/hevy'
import { useIntervals } from '@/providers/intervals'
import { connectionLabel } from '@/providers/remembered'
import { Stacking } from '@/ui/stacking'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import { AccountAvatar, useAccountName } from '@/account/account-avatar'

/**
 * The account menu, a sheet over Home that the avatar opens: the Athlete's
 * profile, what and when they train, their time off, the Coach, their Intervals.icu
 * and Hevy connections, signing out, and deleting the account.
 */
export default function AccountSheet() {
  const { signOut } = useAuth()
  const { state } = useIntervals()
  const hevy = useHevy().state
  const name = useAccountName()
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()

  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls, clipped to the sheet's rounded top.
    <ScrollView
      testID="account-menu"
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="gap-4 bg-sheet px-4 pt-6 pb-4"
    >
      <Stacking>
        {(stacked) => (
          <View className={`gap-3 ${stacked ? '' : 'flex-row items-center'}`}>
            <AccountAvatar />
            <View className="flex-1 gap-0.5">
              <Text variant="heading">{name.title}</Text>
              {name.detail === undefined ? null : (
                <Text variant="caption">{name.detail}</Text>
              )}
            </View>
          </View>
        )}
      </Stacking>
      <View>
        <ListRow
          testID="open-profile"
          title="Your profile"
          detail="Thresholds and zones"
          onPress={() => router.replace('/profile')}
        />
        <ListRow
          testID="open-sports"
          title="What you train"
          onPress={() => router.replace('/sports')}
        />
        <ListRow
          testID="open-availability"
          title="When you can train"
          onPress={() => router.replace('/availability')}
        />
        <ListRow
          testID="open-time-off"
          title="Time off"
          onPress={() => router.replace('/time-off')}
        />
        <ListRow
          testID="open-coach-settings"
          title="Coach"
          detail="Notifications and what it does alone"
          onPress={() => router.replace('/coach-settings')}
        />
        <ListRow
          testID="open-intervals"
          title="Intervals.icu"
          value={
            state.status === 'connected' || state.status === 'lost'
              ? connectionLabel(state.status, undefined)
              : undefined
          }
          onPress={() => router.replace('/intervals')}
        />
        <ListRow
          testID="open-hevy"
          title="Hevy"
          detail="Strength sessions"
          value={
            hevy.status === 'connected' || hevy.status === 'lost'
              ? connectionLabel(hevy.status, undefined)
              : undefined
          }
          onPress={() => router.replace('/hevy')}
        />
        <ListRow
          testID="sign-out"
          title="Sign out"
          hint="Signs you out of TrainWise on this phone"
          onPress={() => void signOut()}
          ends="action"
        />
        <ListRow
          testID="open-delete-account"
          title="Delete my account"
          detail="Erases everything TrainWise keeps about you"
          onPress={() => router.replace('/delete-account')}
          last
        />
      </View>
    </ScrollView>
  )
}
