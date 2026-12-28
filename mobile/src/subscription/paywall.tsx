import { type Href, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { NOTIFIER } from '@/notifications/notifier'
import { useNotifyPermission } from '@/notifications/permission'
import { useUpdatesUntil } from '@/update/keep-updating'
import { updateNow } from '@/update/background'
import { Screen } from '@/ui/screen'
import { LONGER_AFTER_MS } from '@/ui/wait-stage'

import {
  DRAFT_TO_ACCEPT_TABLES,
  keepOutcome,
  readDraftToAccept,
  readUnclearPurchase,
  UNCLEAR_PURCHASE_TABLES,
} from './draft-to-accept'
import { ENTITLEMENT_TABLES, hasAccess, readEntitlement } from './entitlement'
import { whileOpen } from './follow'
import type { PricedPlan } from './offer'
import { type Bought, checked, mayBuy } from './outcome'
import {
  AccessSlow,
  PaywallContent,
  PaywallFooter,
  paywallBarTitle,
  paywallTitle,
} from './paywall-view'
import { buy, checkAgain, restore } from './store'
import { useOffer } from './use-offer'

// Apple's standard terms of use, which hold for an app that sets none of its own.
const TERMS =
  'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
const PRIVACY = 'https://docs.trainwise.dev/getting-started/privacy'

const ASK_EVERY_MS = 2000

const accessArrived = (db: Database): boolean => hasAccess(db, new Date())

// Keeps the button working while TrainWise hears of the purchase, which usually takes seconds.
const awaitAccess = async (db: Database): Promise<void> => {
  const until = Date.now() + LONGER_AFTER_MS
  while (!accessArrived(db) && Date.now() < until) {
    await Promise.race([
      updateNow(db),
      new Promise((resolve) => setTimeout(resolve, until - Date.now())),
    ])
    if (!accessArrived(db))
      await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS))
  }
}

const choose = (_: PricedPlan['id'], next: PricedPlan['id']) => next

interface PaywallProps {
  /** Which of RevenueCat's offerings to sell. */
  readonly offering: string
  /** The Draft whose Accept opened it, accepted once access arrives. */
  readonly draftId?: string
  /** The screen it was opened from, for the link back. */
  readonly back: string
  /** Where the link back always goes; without it, the screen before. */
  readonly backTo?: Href
}

/** Sells the subscription, and closes once TrainWise itself confirms access, never on the store's word alone. */
export function Paywall({ offering, draftId, back, backTo }: PaywallProps) {
  const db = useDatabase()
  const router = useRouter()
  const now = useToday()
  const held = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const bought = useLiveQuery(readDraftToAccept, DRAFT_TO_ACCEPT_TABLES)
  const unclear = useLiveQuery(readUnclearPurchase, UNCLEAR_PURCHASE_TABLES)
  const { offer, reload } = useOffer(offering)
  const reminds = useNotifyPermission() !== 'denied'
  const [chosen, setChosen] = useActionState(choose, 'yearly')
  useUpdatesUntil('access', accessArrived)

  const [attempt, setOutcome] = useActionState(
    (_: Bought | undefined, next: Bought) => next,
    undefined
  )
  // Returned, so the button is busy until it ends and ignores a second tap.
  const run = async (act: () => Promise<Bought>) => {
    const next = await act()
    // TrainWise may know more than the store said.
    if (next === 'unclear') await updateNow(db)
    // Kept before the wait, so the plan is accepted even if the app closes now.
    keepOutcome(db, next, draftId, new Date())
    if (next === 'bought') await awaitAccess(db)
    startTransition(() => setOutcome(next))
    return next
  }

  const answered = typeof offer === 'string' ? undefined : offer
  const trial = held?.hadTrial !== true && (answered?.trial ?? true)
  const plan =
    answered?.plans.find(({ id }) => id === chosen) ?? answered?.plans[0]
  const close = () => {
    if (backTo !== undefined) router.dismissTo(backTo)
    else if (router.canGoBack()) router.back()
    else router.replace('/')
  }
  const onBuy = async () => {
    if (plan === undefined) return
    const next = await run(() => buy(offering, plan.id))
    // After the purchase, so iOS's question never lies over the App Store's sheet.
    if (next === 'bought' && trial) NOTIFIER.ask()
  }
  const outcome = unclear === undefined ? attempt : 'unclear'
  const check = () =>
    run(async () => checked(await checkAgain(), (await updateNow(db)).ok))
  // One that has ended since may be bought again, whatever Draft still waits for it.
  const lapsed = held !== undefined && !held.active && held.endsAt !== null
  const accepting = draftId !== undefined
  const slow = outcome === 'bought' || (bought !== undefined && !lapsed)

  return (
    <View
      testID="paywall"
      className="flex-1"
      ref={(node) =>
        node === null ? undefined : whileOpen(db, { draftId, close })
      }
    >
      <Screen
        title={
          slow
            ? `Your ${trial ? 'trial' : 'subscription'} has started`
            : paywallTitle(trial, accepting)
        }
        barTitle={paywallBarTitle(trial)}
        back={back}
        backTo={backTo}
        footer={
          slow ||
          (mayBuy(outcome) &&
            (offer === 'offline' || offer === 'failed')) ? undefined : (
            <PaywallFooter
              plan={plan}
              trial={trial}
              outcome={outcome}
              now={now}
              onBuy={onBuy}
              onCheck={check}
            />
          )
        }
      >
        {slow ? (
          <AccessSlow accepting={accepting} back={back} onBack={close} />
        ) : (
          <PaywallContent
            offer={offer}
            trial={trial}
            accepting={accepting}
            plan={plan}
            onChoose={(id) => startTransition(() => setChosen(id))}
            outcome={outcome}
            reminds={reminds}
            now={now}
            onReload={reload}
            onRestore={() => (mayBuy(outcome) ? run(restore) : check())}
            onTerms={() => WebBrowser.openBrowserAsync(TERMS)}
            onPrivacy={() => WebBrowser.openBrowserAsync(PRIVACY)}
          />
        )}
      </Screen>
    </View>
  )
}
