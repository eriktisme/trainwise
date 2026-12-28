import { useNetworkState } from 'expo-network'
import { useRouter } from 'expo-router'
import { startTransition, useActionState, useRef } from 'react'
import { View } from 'react-native'

import { testOffline } from '@/api/test-offline'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { awaitAccess } from '@/subscription/await-access'
import {
  DRAFT_TO_ACCEPT_TABLES,
  keepThenAsk,
  readDraftToAccept,
  stillWaits,
} from '@/subscription/draft-to-accept'
import { ENTITLEMENT_TABLES, readEntitlement } from '@/subscription/entitlement'
import { askRefund, type Managed, openInStore } from '@/subscription/manage'
import type { Bought } from '@/subscription/outcome'
import { checkAgain, restore } from '@/subscription/store'
import { SubscriptionView } from '@/subscription/subscription-view'
import { summaryOf } from '@/subscription/summary'
import { useNow } from '@/subscription/use-now'
import { createGuard } from '@/ui/guard'
import { Screen } from '@/ui/screen'

type Outcome = Bought | Managed

/** The plan and the date that matters, with the way to the store that bills it, where it is changed and cancelled. */
export default function SubscriptionScreen() {
  const db = useDatabase()
  const router = useRouter()
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const { isConnected, isInternetReachable } = useNetworkState()
  const bought = useLiveQuery(readDraftToAccept, DRAFT_TO_ACCEPT_TABLES)
  const now = useNow()
  const [outcome, setOutcome] = useActionState(
    (_: Outcome | undefined, next: Outcome) => next,
    undefined
  )
  // One for all that asks the store: a row does not ignore a second tap itself, and a restore never runs beside a refund.
  const guard = useRef(createGuard())
  const run = (act: () => Promise<Outcome>) =>
    guard.current(async () => {
      const next = await act()
      if (next === 'bought')
        await keepThenAsk(db, next, undefined, () => awaitAccess(db))
      startTransition(() => setOutcome(next))
    })
  const store = held?.store ?? null

  return (
    <View testID="subscription" className="flex-1">
      <Screen title="Subscription" back="Home">
        <SubscriptionView
          summary={summaryOf(held, now)}
          store={store}
          offline={
            testOffline() ||
            isConnected === false ||
            isInternetReachable === false
          }
          outcome={outcome}
          waits={stillWaits(bought, held)}
          onManage={() => run(() => openInStore(store))}
          onRefund={() => run(() => askRefund(store))}
          onSubscribe={() => router.push('/subscribe?from=Subscription')}
          onRestore={() => run(restore)}
          onCheck={() =>
            run(async () => {
              await checkAgain()
              // Found once stays found, so nothing is offered for sale.
              return 'bought'
            })
          }
        />
      </Screen>
    </View>
  )
}
