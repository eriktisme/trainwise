import { Text as NativeText, View } from 'react-native'

import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

import type { EntitlementRow } from './entitlement'
import type { Managed } from './manage'
import { type Bought, noteFor, slowToArrive } from './outcome'
import { STORE_NAMES, type SubscriptionSummary } from './summary'
import { TRIAL_DAYS } from './trial'

const STEPS = {
  'update payment': { testID: 'update-payment', label: 'Update how you pay' },
  subscribe: { testID: 'subscribe-again', label: 'Subscribe' },
  'subscribe again': { testID: 'subscribe-again', label: 'Subscribe again' },
  'try free': { testID: 'try-free', label: `Try ${TRIAL_DAYS} days free` },
} as const

interface SubscriptionViewProps {
  /** Undefined until TrainWise has said anything. */
  readonly summary: SubscriptionSummary | undefined
  readonly store: EntitlementRow['store']
  readonly offline: boolean
  /** How the last thing tapped ended, or undefined before one. */
  readonly outcome: Bought | Managed | undefined
  /** Whether something bought still waits for TrainWise to open up. */
  readonly waits: boolean
  readonly onManage: () => unknown
  readonly onRefund: () => unknown
  readonly onSubscribe: () => unknown
  readonly onRestore: () => unknown
  readonly onCheck: () => unknown
}

/** The subscription in one large line, what it means, and what can be done about it in the store. */
export function SubscriptionView({
  summary,
  store,
  offline,
  outcome,
  waits,
  onManage,
  onRefund,
  onSubscribe,
  onRestore,
  onCheck,
}: SubscriptionViewProps) {
  if (summary === undefined)
    return (
      <Text testID="subscription-unknown">
        Your subscription shows here once TrainWise has updated with a signal.
      </Text>
    )
  const { headline, explanation, caution, step, inStore, restores } = summary
  const storeName = STORE_NAMES[store ?? 'other']
  // Found but not open yet, so nothing is offered for sale.
  const found = outcome === 'bought' && waits
  const needsStore = inStore !== undefined || step === 'update payment'
  return (
    <View className="gap-6">
      <View className="gap-2">
        <NativeText
          testID="subscription-headline"
          maxFontSizeMultiplier={2}
          className="font-sans text-2xl font-bold text-foreground"
        >
          {headline}
        </NativeText>
        {explanation === undefined ? null : <Text>{explanation}</Text>}
      </View>
      {caution === undefined ? null : (
        <View testID="payment-failed">
          <ErrorState
            title="Your payment did not go through"
            message={caution}
          />
        </View>
      )}
      {found ? (
        <View className="gap-4">
          <Text testID="access-slow">
            {`Your subscription was found. ${slowToArrive(false)}`}
          </Text>
          <Button
            testID="check-again"
            variant="outline"
            label="Check again"
            onPress={onCheck}
          />
        </View>
      ) : null}
      <Outcome outcome={outcome} storeName={storeName} />
      {needsStore && offline ? (
        <View testID="subscription-offline">
          <ErrorState
            title="No connection"
            message={`This is what TrainWise last knew. Managing your subscription in ${storeName} needs one.`}
          />
        </View>
      ) : null}
      {step === undefined ||
      (step === 'update payment' ? offline : found) ? null : (
        <Button
          {...STEPS[step]}
          onPress={step === 'update payment' ? onManage : onSubscribe}
        />
      )}
      {inStore !== undefined && !offline ? (
        <View className="border-t border-border">
          <ListRow
            testID="manage-subscription"
            title={`Manage in ${storeName}`}
            ends="elsewhere"
            onPress={() => void onManage()}
            last={inStore === 'manage'}
          />
          {inStore === 'manage' ? null : (
            <ListRow
              testID="ask-refund"
              title="Ask for a refund"
              detail={`${store === 'play store' ? 'Google' : 'Apple'} decides whether you get one`}
              ends="elsewhere"
              onPress={() => void onRefund()}
              last
            />
          )}
        </View>
      ) : null}
      {restores === true ? (
        <Button
          testID="restore-purchases"
          variant="plain"
          label="Restore purchases"
          onPress={onRestore}
        />
      ) : null}
    </View>
  )
}

function Outcome({
  outcome,
  storeName,
}: Pick<SubscriptionViewProps, 'outcome'> & {
  readonly storeName: string
}) {
  if (outcome === 'refund asked')
    return (
      <Text testID="refund-asked">
        Apple has your refund request, and tells you by email what it decides.
      </Text>
    )
  const note =
    outcome === 'failed'
      ? {
          title: 'That did not open',
          message: `TrainWise could not open ${storeName}. Try again in a moment.`,
        }
      : outcome === 'opened'
        ? undefined
        : noteFor(outcome, false)
  return note === undefined ? null : (
    <View testID="subscription-note">
      <ErrorState {...note} />
    </View>
  )
}
