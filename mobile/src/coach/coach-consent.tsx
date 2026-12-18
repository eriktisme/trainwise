import { type ReactNode, startTransition, useActionState } from 'react'
import { Pressable, Text as NativeText, View } from 'react-native'

import { answerConsent } from '@/consents/consents'
import { ConsentStep } from '@/consents/consent-step'
import { useDatabase } from '@/db/context'
import { BulletList } from '@/ui/bullet-list'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

const SENT = [
  'What you write to it, and the conversation so far',
  'What it looks up: your plan, activities, Fitness, Fatigue, Form and Readiness, with the sleep, resting heart rate, HRV and Check-ins behind it, and your forecasts',
  'Pain you tell it about',
]

/** Kept off: one line and a way to turn the Coach on, above the rest of the Coach tab. */
export function CoachKeptOff() {
  const db = useDatabase()
  return (
    <View testID="coach-kept-off" className="gap-1">
      <Text variant="caption">
        The Coach is off, so nothing goes to Anthropic. Your plan still adapts,
        though changes the Coach would suggest don’t come.
      </Text>
      <Button
        testID="turn-coach-on"
        variant="plain"
        label="Turn the Coach on"
        onPress={() => answerConsent(db, 'coach', true)}
      />
    </View>
  )
}

const flip = (open: boolean) => !open

/** One line of the consent that opens in place, so the screen fits a small phone with every line closed. */
function Detail({
  testID,
  title,
  first = false,
  children,
}: {
  readonly testID: string
  readonly title: string
  readonly first?: boolean
  readonly children: ReactNode
}) {
  const [open, toggle] = useActionState(flip, false)
  return (
    <View className={first ? undefined : 'border-t border-border'}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => startTransition(toggle)}
        className="min-h-12 flex-row items-center gap-2 px-3.5 active:opacity-70"
      >
        <NativeText className="flex-1 py-3 font-sans text-base font-medium text-foreground">
          {title}
        </NativeText>
        <Icon
          name={open ? 'up' : 'down'}
          size={18}
          colorClassName="accent-muted"
        />
      </Pressable>
      {open ? <View className="gap-2 px-3.5 pb-3.5">{children}</View> : null}
    </View>
  )
}

/**
 * The whole Coach tab until the Athlete answers, as Setup asks its own:
 * what the Coach is in two lines, what it sends, what Anthropic keeps and
 * what it can change a tap away, and two answers of equal weight.
 */
export function CoachConsentStep({
  returning,
}: {
  /** They talked to the Coach before it asked. */
  readonly returning: boolean
}) {
  const db = useDatabase()
  return (
    <ConsentStep
      testID="coach-consent"
      aboveTabs
      title="The Coach is an AI"
      lead={
        returning
          ? 'You’ve talked to the Coach before. It now asks first.'
          : undefined
      }
      buttons={
        <>
          <Button
            testID="turn-coach-on"
            variant="outline"
            label="Turn the Coach on"
            onPress={() => answerConsent(db, 'coach', true)}
          />
          <Button
            testID="keep-coach-off"
            variant="outline"
            label="Keep the Coach off"
            onPress={() => answerConsent(db, 'coach', false)}
          />
        </>
      }
    >
      <Text>
        It explains your plan and suggests changes. It runs on Claude, by
        Anthropic, a US company, and it can be wrong.
      </Text>
      <View className="rounded-2xl border border-border">
        <Detail testID="coach-sends" title="What goes to Anthropic" first>
          <BulletList title="Each time the Coach works" items={SENT} />
          <Text variant="caption">
            Also when it writes a Workout Review, or prepares a Proposal for
            something TrainWise noticed.
          </Text>
        </Detail>
        <Detail testID="coach-kept" title="What Anthropic keeps">
          {/* #463 settles this sentence from the privacy policy; the release waits on it. */}
          <Text>
            [What Anthropic keeps, and for how long, from the privacy policy]
          </Text>
        </Detail>
        <Detail testID="coach-changes" title="What it can change">
          <Text>
            Nothing on its own. Your plan changes only when you accept a
            Proposal.
          </Text>
        </Detail>
      </View>
      <Text variant="caption">You can turn it off any time in Privacy.</Text>
    </ConsentStep>
  )
}
