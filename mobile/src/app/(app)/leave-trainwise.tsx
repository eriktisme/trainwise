import { useAuth } from '@clerk/expo'
import { router } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { StillBilledNote } from '@/subscription/still-billed'
import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

/**
 * The ways out for an Athlete who stops during setup, such as one who does
 * not agree to TrainWise using their health data: signing out keeps the
 * account, so they can come back; they can take their data along; deleting
 * the account erases everything, behind its own two confirmations.
 */
export default function LeaveTrainWiseSheet() {
  const { signOut } = useAuth()
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls, clipped to the sheet's rounded top.
    <ScrollView
      testID="leave-trainwise-sheet"
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="gap-4 bg-sheet px-4 pt-6 pb-4"
    >
      <Text variant="heading" accessibilityRole="header">
        Leave TrainWise
      </Text>
      <StillBilledNote />
      <View>
        <ListRow
          testID="leave-sign-out"
          title="Sign out"
          detail="Your account stays, so you can come back later"
          onPress={() => void signOut()}
          ends="action"
        />
        <ListRow
          testID="leave-export"
          title="Export your data"
          detail="Everything TrainWise keeps about you, as one file"
          onPress={() => router.replace('/export')}
        />
        <ListRow
          testID="leave-delete-account"
          title="Delete my account"
          detail="Erases your account and your sign-in"
          danger
          onPress={() => router.replace('/delete-account')}
          last
        />
      </View>
      <Button
        testID="leave-cancel"
        variant="outline"
        label="Not now"
        onPress={() => router.back()}
      />
    </ScrollView>
  )
}
