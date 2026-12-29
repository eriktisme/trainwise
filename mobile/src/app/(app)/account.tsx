import { useAuth } from '@clerk/expo'
import { router } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppleHealth } from '@/apple-health/apple-health'
import { useLiveQuery } from '@/db/live-query'
import { useHevy } from '@/providers/hevy'
import { useIntervals } from '@/providers/intervals'
import { connectionsValue } from '@/providers/connections'
import { ENTITLEMENT_TABLES, readEntitlement } from '@/subscription/entitlement'
import { summaryOf } from '@/subscription/summary'
import { useNow } from '@/subscription/use-now'
import { Stacking } from '@/ui/stacking'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import { AccountAvatar, useAccountName } from '@/account/account-avatar'

/**
 * The account menu, a sheet over a tab that the avatar opens: under You,
 * the Athlete's profile, what and when they train and their time off; under
 * TrainWise, their subscription, the Coach, their Connections and Privacy; then signing out, and
 * deleting the account.
 */
export default function AccountSheet() {
  const { signOut } = useAuth()
  const { state } = useIntervals()
  const hevy = useHevy().state
  const health = useAppleHealth().state
  const name = useAccountName()
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const now = useNow()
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
        <Text variant="label" tone="muted" accessibilityRole="header">
          You
        </Text>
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
          last
        />
      </View>
      <View>
        <Text variant="label" tone="muted" accessibilityRole="header">
          TrainWise
        </Text>
        <ListRow
          testID="open-subscription"
          title="Subscription"
          detail={summaryOf(held, now)?.row}
          onPress={() => router.replace('/subscription')}
        />
        <ListRow
          testID="open-coach-settings"
          title="Coach"
          detail="Notifications and what it does alone"
          onPress={() => router.replace('/coach-settings')}
        />
        <ListRow
          testID="open-connections"
          title="Connections"
          detail={
            health.status === 'unavailable'
              ? 'Intervals.icu and Hevy'
              : 'Intervals.icu, Hevy and Apple Health'
          }
          value={connectionsValue(state, hevy, health)}
          onPress={() => router.replace('/connections')}
        />
        <ListRow
          testID="open-privacy"
          title="Privacy"
          detail="What TrainWise uses and sends"
          onPress={() => router.replace('/privacy')}
          last
        />
      </View>
      <View className="border-t border-border">
        <ListRow
          testID="sign-out"
          title="Sign out"
          hint="Signs you out of TrainWise on this phone"
          onPress={() => void signOut()}
          ends="action"
        />
        <ListRow
          testID="open-export"
          title="Export your data"
          detail="A copy as a file, and a token for scripts"
          onPress={() => router.replace('/export')}
        />
        <ListRow
          testID="open-download-everything"
          title="Download everything"
          detail="All TrainWise keeps about you, as one file"
          onPress={() => router.replace('/download-everything')}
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
