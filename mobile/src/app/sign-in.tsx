import { AuthView } from '@clerk/expo/native-components'
import { useSyncExternalStore } from 'react'
import { View } from 'react-native'

import { subscribeToErased, wasErased } from '@/account/erasure'
import { Text } from '@/ui/text'

// Clerk's native sign-in and sign-up, with Apple, Google and email as the dashboard enables them.
export default function SignIn() {
  const erased = useSyncExternalStore(subscribeToErased, wasErased)
  return (
    <View testID="sign-in" className="flex-1 bg-background">
      {erased ? (
        // The end of deleting an account, which signing out takes the Athlete away from.
        <View
          testID="account-erased"
          accessible
          className="mx-4 mt-safe gap-1 rounded-2xl bg-positive-soft p-4"
        >
          <Text className="font-semibold">Your account is deleted</Text>
          <Text>
            Everything TrainWise kept about you is gone, and Intervals.icu no
            longer lists TrainWise. Your training there stays as it is.
          </Text>
        </View>
      ) : null}
      <AuthView />
    </View>
  )
}
