import { type Href, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { startTransition, useActionState, useOptimistic } from 'react'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { NOTIFIER } from '@/notifications/notifier'
import { useNotifyPermission } from '@/notifications/permission'
import { useUpdatesUntil } from '@/update/keep-updating'
import { Screen } from '@/ui/screen'

import { accessArrived, awaitAccess, refreshEntitlement } from './await-access'
import {
  DRAFT_TO_ACCEPT_TABLES,
  keepOutcome,
  keepThenAsk,
  readDraftToAccept,
  readUnclearPurchase,
  stillWaits,
  UNCLEAR_PURCHASE_TABLES,
} from './draft-to-accept'
import { ENTITLEMENT_TABLES, readEntitlement } from './entitlement'
import { whileAsking } from './find-purchase'
import { whileOpen } from './follow'
import type { PricedPlan } from './offer'
import { type Bought, checked, mayBuy, openedAgain } from './outcome'
import {
  AccessSlow,
  PaywallContent,
  PaywallFooter,
  paywallBarTitle,
  paywallTitle,
} from './paywall-view'
import { buy, checkAgain, redeem, restore } from './store'
import { useNow } from './use-now'
import { useOffer } from './use-offer'

// Apple's standard terms of use, which hold for an app that sets none of its own.
const TERMS =
  'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
const PRIVACY = 'https://docs.trainwise.dev/getting-started/privacy'

const choose = (_: PricedPlan['id'], next: PricedPlan['id']) => next

interface PaywallProps {
  /** The Draft whose Accept opened it, accepted once access arrives. */
  readonly draftId?: string
  /** The screen it was opened from, for the link back. */
  readonly back: string
  /** Where the link back always goes; without it, the screen before. */
  readonly backTo?: Href
}

/** Sells the subscription, and closes once TrainWise itself confirms access, never on the store's word alone. */
export function Paywall({ draftId, back, backTo }: PaywallProps) {
  const db = useDatabase()
  const router = useRouter()
  const now = useNow()
  const access = useLiveQuery(readEntitlement, ENTITLEMENT_TABLES)
  const bought = useLiveQuery(readDraftToAccept, DRAFT_TO_ACCEPT_TABLES)
  const unclear = useLiveQuery(readUnclearPurchase, UNCLEAR_PURCHASE_TABLES)
  const { offer, reload } = useOffer()
  const reminds = useNotifyPermission() !== 'denied'
  const [chosen, setChosen] = useActionState(choose, 'yearly')
  useUpdatesUntil('access', accessArrived)

  const [attempt, setOutcome] = useActionState(
    (_: Bought | undefined, next: Bought) => next,
    undefined
  )
  // Returned, so the button is busy until it ends and ignores a second tap.
  const run = (act: () => Promise<Bought>, asked = false) =>
    whileAsking(async () => {
      const next = await act()
      await keepThenAsk(db, next, draftId, () =>
        next === 'bought'
          ? awaitAccess(db)
          : asked
            ? Promise.resolve()
            : refreshEntitlement(db)
      )
      startTransition(() => setOutcome(next))
      return next
    })

  const answered = typeof offer === 'string' ? undefined : offer
  const trial = access?.hadTrial !== true && (answered?.trial ?? true)
  const plan =
    answered?.plans.find(({ id }) => id === chosen) ?? answered?.plans[0]
  const close = () => {
    if (backTo !== undefined) router.dismissTo(backTo)
    else if (router.canGoBack()) router.back()
    else router.replace('/')
  }
  const waitlist = answered?.waitlist
  // While buying the screen stays as it was, though the purchase is kept as soon as it may exist.
  const [held, hold] = useOptimistic<
    { readonly outcome: Bought | undefined } | undefined
  >(undefined)
  const outcome =
    held === undefined
      ? unclear === undefined
        ? attempt
        : 'unclear'
      : held.outcome
  const look = async (): Promise<Bought> => {
    const store = await checkAgain()
    if (store === 'bought') return store
    const found = checked(store, await refreshEntitlement(db))
    // What was done in the App Store can take a moment to show, and opening it again buys nothing twice.
    return waitlist !== undefined && found === 'nothing to restore'
      ? 'unclear'
      : found
  }
  const check = () => run(look, true)
  const buyOrRedeem = async (id: PricedPlan['id']): Promise<Bought> => {
    if (waitlist === undefined) return buy(id)
    const left = await redeem(waitlist, () =>
      keepOutcome(db, 'unclear', draftId, new Date())
    )
    return left === 'unclear' ? look() : openedAgain(outcome, left)
  }
  const onBuy = async () => {
    if (plan === undefined) return
    const work = run(() => buyOrRedeem(plan.id), waitlist !== undefined)
    startTransition(async () => {
      hold({ outcome })
      await work
    })
    const next = await work
    // After the purchase, so iOS's question never lies over the App Store's sheet.
    if (next === 'bought' && trial) NOTIFIER.ask()
  }
  const accepting = draftId !== undefined
  const slow =
    held === undefined && (outcome === 'bought' || stillWaits(bought, access))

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
              waitlist={waitlist}
              outcome={outcome}
              now={now}
              onBuy={onBuy}
              onCheck={check}
            />
          )
        }
      >
        {slow ? (
          <AccessSlow
            accepting={accepting}
            back={back}
            onBack={close}
            onCheck={async () => {
              await checkAgain()
              await awaitAccess(db)
            }}
          />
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
