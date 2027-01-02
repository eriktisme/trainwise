import { useWindowDimensions, View } from 'react-native'

import { CANNOT_REACH, NO_ANSWER_TITLES } from '@/api/no-answer'
import { Button } from '@/ui/button'
import { ChoiceList } from '@/ui/choice-list'
import { Icon } from '@/ui/icon'
import { markSize } from '@/ui/layout'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { ErrorState } from '@/ui/states'
import { firstLineHeight, Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'

import {
  billed,
  footerOf,
  planChoice,
  type PricedPlan,
  type TimelinePoint,
  timelineOf,
  type WaitlistOffer,
} from './offer'
import { type Bought, mayBuy, notDone, noteFor, slowToArrive } from './outcome'
import type { OfferState } from './use-offer'

const INCLUDED = [
  'A season plan built around your races, which adapts with you',
  'Every workout on your phone, and your runs and rides on your watch',
  'A Coach to ask about your training, any time',
] as const

/** The paywall's title, which promises free days only to an Athlete who gets them. */
export const paywallTitle = (trial: boolean, accepting: boolean): string => {
  if (trial) return 'Try TrainWise free for 14\u00A0days'
  return accepting ? 'Subscribe to start your plan' : 'Subscribe to continue'
}

/** The title small in the bar, where half of a narrow phone's width is all there is. */
export const paywallBarTitle = (trial: boolean): string =>
  trial ? 'Free trial' : 'Subscription'

interface PaywallProps {
  readonly offer: OfferState
  readonly trial: boolean
  /** Whether it was opened to accept a first Season Plan, rather than to subscribe again. */
  readonly accepting: boolean
  readonly plan: PricedPlan | undefined
  readonly onChoose: (id: PricedPlan['id']) => void
  /** How the last attempt ended, or undefined before one. */
  readonly outcome: Bought | undefined
  /** Whether this phone may remind the Athlete before the trial ends. */
  readonly reminds: boolean
  readonly now: Date
  readonly onReload: () => unknown
  readonly onRestore: () => unknown
  readonly onTerms: () => unknown
  readonly onPrivacy: () => unknown
}

/** What the subscription includes, what it costs and what happens when. */
export function PaywallContent({
  offer,
  trial,
  accepting,
  plan,
  onChoose,
  outcome,
  reminds,
  now,
  onReload,
  onRestore,
  onTerms,
  onPrivacy,
}: PaywallProps) {
  const note = noteFor(outcome, accepting)
  const isWaitlist = typeof offer !== 'string' && offer.waitlist !== undefined
  return (
    <View className="gap-6">
      <View className="gap-2">
        {INCLUDED.map((line) => (
          <View key={line} className="flex-row gap-2">
            <Icon
              name="check"
              size={18}
              line="body"
              colorClassName="accent-accent"
            />
            <Text className="flex-1">{line}</Text>
          </View>
        ))}
      </View>
      {note === undefined ? null : (
        <View testID="paywall-note">
          <ErrorState title={note.title} message={note.message} />
        </View>
      )}
      {/* Nothing to choose while an earlier purchase may have gone through; the waitlist's offer has no choice. */}
      {!mayBuy(outcome) && !isWaitlist ? null : offer === 'offline' ||
        offer === 'unreachable' ||
        offer === 'failed' ? (
        <View testID="paywall-no-prices">
          <ErrorState
            title={
              offer === 'failed'
                ? 'The prices did not load'
                : NO_ANSWER_TITLES[offer]
            }
            message={
              offer === 'offline'
                ? `Starting ${trial ? 'the trial' : 'your subscription'} needs one.${accepting ? ' Your plan is still waiting.' : ''}`
                : offer === 'unreachable'
                  ? `${CANNOT_REACH} Starting ${trial ? 'the trial' : 'your subscription'} works once it can.${accepting ? ' Your plan is still waiting.' : ''}`
                  : `Try again in a moment.${accepting ? ' Your plan is still waiting.' : ''}`
            }
            onRetry={onReload}
          />
        </View>
      ) : (
        <Waiting
          waiting={offer === 'loading'}
          longer="The App Store is taking longer than usual. The prices show here once it answers."
          placeholder={
            <Placeholder label="Bringing in the prices">
              <View className="gap-2">
                <PlaceholderBlock className="h-5 w-32" />
                <PlaceholderBlock className="h-18 w-full" />
                <PlaceholderBlock className="h-13 w-full" />
              </View>
            </Placeholder>
          }
        >
          {offer === 'loading' || plan === undefined ? null : (
            <View className="gap-6">
              {offer.waitlist === undefined ? (
                <View className="gap-2">
                  <ChoiceList
                    label="How to pay"
                    choices={offer.plans.map(planChoice)}
                    value={plan.id}
                    onChange={onChoose}
                  />
                  {offer.missedWaitlistOffer ? (
                    <Text testID="missed-waitlist-offer">
                      The waitlist price is for a first subscription only.
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View testID="waitlist-offer" className="gap-0.5">
                  <Text variant="label">Your waitlist offer</Text>
                  <Text variant="heading">
                    {`${offer.waitlist.firstYear} for your first year`}
                  </Text>
                  <Text>{`Then ${billed(plan)}`}</Text>
                </View>
              )}
              {trial ? (
                <Timeline
                  points={timelineOf(
                    plan,
                    now,
                    reminds,
                    offer.waitlist?.firstYear
                  )}
                />
              ) : null}
            </View>
          )}
        </Waiting>
      )}
      <View className="flex-row flex-wrap gap-x-6">
        <Button
          testID="restore-purchases"
          variant="plain"
          label="Restore purchases"
          onPress={onRestore}
        />
        <Button variant="plain" label="Terms" onPress={onTerms} />
        <Button variant="plain" label="Privacy" onPress={onPrivacy} />
      </View>
    </View>
  )
}

/** The dates of a trial started today, on a line from the first to the day it is billed. */
export function Timeline({
  points,
}: {
  readonly points: readonly TimelinePoint[]
}) {
  const { fontScale } = useWindowDimensions()
  const dot = markSize(10, fontScale)
  const first = firstLineHeight('body', fontScale)
  return (
    <View testID="trial-timeline">
      {points.map(({ when, what }, at) => (
        <View
          key={when}
          accessible
          accessibilityLabel={`${when}. ${what}`}
          className="flex-row gap-3"
        >
          <View className="items-center" style={{ width: dot }}>
            <View
              style={{ width: dot, height: dot, marginTop: (first - dot) / 2 }}
              className={`rounded-full ${at === 0 ? 'bg-accent' : 'bg-muted'}`}
            />
            {at === points.length - 1 ? null : (
              <View
                style={{ marginBottom: (dot - first) / 2 }}
                className="w-0.5 flex-1 bg-border"
              />
            )}
          </View>
          <View
            className={`flex-1 gap-0.5 ${at === points.length - 1 ? '' : 'pb-4'}`}
          >
            <Text className="font-semibold">{when}</Text>
            <Text>{what}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

/** What the button starts, what it costs and until when it is free, held in reach of the thumb. */
export function PaywallFooter({
  plan,
  trial,
  waitlist,
  outcome,
  now,
  onBuy,
  onCheck,
}: Pick<PaywallProps, 'plan' | 'trial' | 'outcome' | 'now'> & {
  readonly waitlist?: WaitlistOffer
  readonly onBuy: () => unknown
  readonly onCheck: () => unknown
}) {
  // Never a second purchase while the first may have gone through.
  if (!mayBuy(outcome))
    return (
      <>
        <Button testID="check-again" label="Check again" onPress={onCheck} />
        {waitlist === undefined ? null : (
          <Button
            testID="open-app-store"
            variant="outline"
            label="Open the App Store again"
            onPress={onBuy}
          />
        )}
      </>
    )
  if (plan === undefined)
    return (
      <Placeholder label="Bringing in the price">
        <View className="items-center gap-2">
          <PlaceholderBlock className="h-5 w-56" />
          <PlaceholderBlock className="h-4 w-48" />
          <PlaceholderBlock className="h-12 w-full" />
        </View>
      </Placeholder>
    )
  const { terms, cancel, button } = footerOf(
    plan,
    trial,
    now,
    waitlist?.firstYear
  )
  return (
    <>
      <View className="gap-0.5">
        <Text testID="paywall-terms" className="text-center font-semibold">
          {terms}
        </Text>
        <Text variant="caption" className="text-center">
          {cancel}
        </Text>
      </View>
      <Button
        testID="subscribe"
        label={notDone(outcome) ? 'Try again' : button}
        onPress={onBuy}
      />
    </>
  )
}

/** Paid for, while TrainWise has not confirmed it yet: nothing more to do, and never a second purchase. */
export function AccessSlow({
  accepting,
  back,
  onBack,
  onCheck,
}: Pick<PaywallProps, 'accepting'> & {
  /** The screen the way back leads to, when no plan waits. */
  readonly back: string
  readonly onBack: () => unknown
  readonly onCheck: () => unknown
}) {
  return (
    <View testID="access-slow" className="gap-4">
      <Text>{`${slowToArrive(accepting)} You can go back meanwhile.`}</Text>
      <Button
        label={accepting ? 'Back to your plan' : `Back to ${back}`}
        onPress={onBack}
      />
      <Button
        testID="check-again"
        variant="outline"
        label="Check again"
        onPress={onCheck}
      />
    </View>
  )
}
