import { useAuth } from '@clerk/expo'
import type { ErrorBoundaryProps } from 'expo-router'
import { Suspense, use } from 'react'
import { View } from 'react-native'

import { DatabaseContext } from '@/db/context'
import { type Database, phoneDatabase } from '@/db/database'
import { followProductEvents } from '@/product-events/follow'
import { ConnectedStack } from '@/providers/connected-stack'
import { ErrorState } from '@/ui/states'
import { followSubscription } from '@/subscription/follow'
import { syncInBackground } from '@/update/sync'
import { followWidget } from '@/widgets/write'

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
  const db = use(
    phoneDatabase(userId, (opened: Database) => {
      syncInBackground(opened)
      followProductEvents(opened, userId)
      followWidget(opened)
      followSubscription(opened)
    })
  )

  return (
    <DatabaseContext value={db}>
      <ConnectedStack />
    </DatabaseContext>
  )
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 justify-center bg-background px-4">
      <ErrorState
        title="Your data did not open"
        message="TrainWise could not open what it keeps on this phone. Trying again usually works; if not, restart the app."
        onRetry={() => void retry()}
      />
    </View>
  )
}
