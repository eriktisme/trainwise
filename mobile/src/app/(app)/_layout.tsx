import { useAuth } from '@clerk/expo'
import { type ErrorBoundaryProps, Stack } from 'expo-router'
import { Suspense, use } from 'react'
import { Pressable, Text, View } from 'react-native'

import { DatabaseContext } from '@/db/context'
import { phoneDatabase } from '@/db/database'
import { fetchChangesInBackground } from '@/sync/background'

// Every screen here is for a signed-in person; the root layout keeps everyone else out.
export default function SignedInLayout() {
  const { userId } = useAuth()
  if (userId == null) return null
  return (
    <Suspense fallback={null}>
      <WithDatabase userId={userId} />
    </Suspense>
  )
}

// Screens read only from the phone's database, so they wait for it to match this build's tables.
function WithDatabase({ userId }: { readonly userId: string }) {
  const db = use(phoneDatabase(userId, fetchChangesInBackground))

  return (
    <DatabaseContext value={db}>
      <Stack screenOptions={{ headerShown: false }} />
    </DatabaseContext>
  )
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-background px-8">
      <Text className="text-center font-sans text-base text-foreground">
        TrainWise could not open its data on this phone.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        className="min-h-11 justify-center px-4"
      >
        <Text className="font-sans text-base font-medium text-accent">
          Try again
        </Text>
      </Pressable>
    </View>
  )
}
