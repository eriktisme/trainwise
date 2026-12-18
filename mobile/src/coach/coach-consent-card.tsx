import { View } from 'react-native'

import { answerConsent } from '@/consents/consents'
import { useDatabase } from '@/db/context'
import { BulletList } from '@/ui/bullet-list'
import { Button } from '@/ui/button'
import { ButtonPair } from '@/ui/button-pair'
import { Card } from '@/ui/card'
import { Text } from '@/ui/text'

const SENT = [
  'What you write to it, and the conversation so far',
  'What it looks up to answer: your plan and workouts, your activities and how they felt, your Fitness, Fatigue, Form and Readiness with the sleep, resting heart rate, HRV and Check-in answers behind it, and your forecasts',
  'Pain you tell it about',
]

/**
 * What the Coach is and what it sends to Anthropic, asked on the Coach tab
 * before the Coach does anything, with two answers of equal weight. Kept
 * off, it shrinks to one line and a way to turn it on.
 */
export function CoachConsentCard({ keptOff }: { readonly keptOff: boolean }) {
  const db = useDatabase()
  const turnOn = () => answerConsent(db, 'coach', true)

  if (keptOff)
    return (
      <View testID="coach-kept-off" className="gap-1">
        <Text variant="caption">
          The Coach is off, so nothing goes to Anthropic. Your plan still
          adapts, though changes the Coach would suggest don’t come.
        </Text>
        <Button
          testID="turn-coach-on"
          variant="plain"
          label="Turn the Coach on"
          onPress={turnOn}
        />
      </View>
    )

  return (
    <View testID="coach-consent-card">
      <Card>
        <Text variant="heading" accessibilityRole="header">
          The Coach is an AI
        </Text>
        <Text>
          It runs on Claude, a model made by Anthropic, a US company, and it can
          be wrong.
        </Text>
        <BulletList
          title="Sent to Anthropic when the Coach works"
          items={SENT}
        />
        <Text>
          The same goes there when the Coach writes a Workout Review, or
          prepares a Proposal for something TrainWise noticed.
        </Text>
        {/* #463 settles this sentence from the privacy policy; the release waits on it. */}
        <Text>
          [What Anthropic keeps, and for how long, from the privacy policy]
        </Text>
        <Text>
          Your plan changes only when you accept a Proposal. You can turn the
          Coach off any time in Privacy.
        </Text>
        <ButtonPair>
          <Button
            testID="keep-coach-off"
            variant="outline"
            label="Keep the Coach off"
            onPress={() => answerConsent(db, 'coach', false)}
          />
          <Button
            testID="turn-coach-on"
            variant="outline"
            label="Turn the Coach on"
            onPress={turnOn}
          />
        </ButtonPair>
      </Card>
    </View>
  )
}
