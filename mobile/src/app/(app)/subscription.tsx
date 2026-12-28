import { useNetworkState } from 'expo-network'
import { useRouter } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { testOffline } from '@/api/test-offline'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { awaitAccess } from '@/subscription/await-access'
import { ENTITLEMENT_TABLES, readEntitlement } from '@/subscription/entitlement'
import { askRefund, type Managed, openInStore } from '@/subscription/manage'
import type { Bought } from '@/subscription/outcome'
import { restore } from '@/subscription/store'
import { SubscriptionView } from '@/subscription/subscription-view'
import { summaryOf } from '@/subscription/summary'
import { Screen } from '@/ui/screen'

type Outcome = Bought | Managed

/** The plan and the date that matters, with the way to the store that bills it, where it is changed and cancelled. */
export default function SubscriptionScreen() {
  const db = useDatabase()
  const router = useRouter()
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const { isConnected, isInternetReachable } = useNetworkState()
  const today = useToday()
  const [outcome, setOutcome] = useActionState(
    (_: Outcome | undefined, next: Outcome) => next,
    undefined
  )
  // Returned, so the button is busy until it ends and ignores a second tap.
  const run = async (act: () => Promise<Outcome>) => {
    const next = await act()
    if (next === 'bought') await awaitAccess(db)
    startTransition(() => setOutcome(next))
  }
  const store = held?.store ?? null

  return (
    <View testID="subscription" className="flex-1">
      <Screen title="Subscription" back="Home">
        <SubscriptionView
          summary={summaryOf(held, today)}
          store={store}
          offline={
            testOffline() ||
            isConnected === false ||
            isInternetReachable === false
          }
          outcome={outcome}
          onManage={() => run(() => openInStore(store))}
          onRefund={() => run(() => askRefund(store))}
          onSubscribe={() => router.push('/subscribe?from=Subscription')}
          onRestore={() => run(restore)}
        />
      </Screen>
    </View>
  )
}
