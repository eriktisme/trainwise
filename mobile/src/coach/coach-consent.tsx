import { View } from 'react-native'

import { answerConsent } from '@/consents/consents'
import { ConsentStep } from '@/consents/consent-step'
import { useDatabase } from '@/db/context'
import { BulletList } from '@/ui/bullet-list'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

const SENT = [
  'What you write to it, and the conversation so far',
  'What it looks up to answer: your plan and workouts, your activities and how they felt, your Fitness, Fatigue, Form and Readiness with the sleep, resting heart rate, HRV and Check-in answers behind it, and your forecasts',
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

/**
 * What the Coach is and what it sends to Anthropic, the whole Coach tab
 * until the Athlete answers, so nothing of the Coach shows before they do.
 * The two answers carry equal weight.
 */
export function CoachConsentStep() {
  const db = useDatabase()
  return (
    <ConsentStep
      testID="coach-consent"
      aboveTabs
      title="The Coach is an AI"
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
        It runs on Claude, a model made by Anthropic, a US company, and it can
        be wrong.
      </Text>
      <BulletList title="Sent to Anthropic when the Coach works" items={SENT} />
      <Text>
        The same goes there when the Coach writes a Workout Review, or prepares
        a Proposal for something TrainWise noticed.
      </Text>
      {/* #463 settles this sentence from the privacy policy; the release waits on it. */}
      <Text>
        [What Anthropic keeps, and for how long, from the privacy policy]
      </Text>
      <Text>
        Your plan changes only when you accept a Proposal. You can turn the
        Coach off any time in Privacy.
      </Text>
    </ConsentStep>
  )
}
