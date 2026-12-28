import { Text as NativeText, View } from 'react-native'

import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'

import type { EntitlementRow } from './entitlement'
import type { Managed } from './manage'
import { type Bought, noteFor } from './outcome'
import { STORE_NAMES, type SubscriptionSummary } from './summary'
import { TRIAL_DAYS } from './trial'

interface SubscriptionViewProps {
  /** Undefined until TrainWise has said anything. */
  readonly summary: SubscriptionSummary | undefined
  readonly store: EntitlementRow['store']
  readonly offline: boolean
  /** How the last thing tapped ended, or undefined before one. */
  readonly outcome: Bought | Managed | undefined
  readonly onManage: () => unknown
  readonly onRefund: () => unknown
  readonly onSubscribe: () => unknown
  readonly onRestore: () => unknown
}

/** The subscription in one large line, what it means, and what can be done about it in the store. */
export function SubscriptionView({
  summary,
  store,
  offline,
  outcome,
  onManage,
  onRefund,
  onSubscribe,
  onRestore,
}: SubscriptionViewProps) {
  if (summary === undefined)
    return (
      <Text testID="subscription-unknown">
        Your subscription shows here once TrainWise has updated with a signal.
      </Text>
    )
  const { headline, explanation, caution, step, restores = false } = summary
  const storeName = STORE_NAMES[store ?? 'other']
  const inStore =
    step !== undefined && step !== 'subscribe' && step !== 'try free'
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
      <Outcome outcome={outcome} storeName={storeName} />
      {inStore && offline ? (
        <View testID="subscription-offline">
          <ErrorState
            title="No signal"
            message={`This is what TrainWise last knew. Managing your subscription in ${storeName} needs signal.`}
          />
        </View>
      ) : null}
      {step === 'update payment' && !offline ? (
        <Button
          testID="update-payment"
          label="Update how you pay"
          onPress={onManage}
        />
      ) : null}
      {(step === 'manage' || step === 'manage or refund') && !offline ? (
        <View className="border-t border-border">
          <ListRow
            testID="manage-subscription"
            title={`Manage in ${storeName}`}
            ends="elsewhere"
            onPress={() => void onManage()}
            last={step === 'manage'}
          />
          {step === 'manage' ? null : (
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
      {step === 'subscribe' ? (
        <Button
          testID="subscribe-again"
          label="Subscribe again"
          onPress={onSubscribe}
        />
      ) : null}
      {step === 'try free' ? (
        <Button
          testID="try-free"
          label={`Try ${TRIAL_DAYS} days free`}
          onPress={onSubscribe}
        />
      ) : null}
      {restores ? (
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
}: {
  readonly outcome: SubscriptionViewProps['outcome']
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
