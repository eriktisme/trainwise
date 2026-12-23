import { useAuth } from '@clerk/expo'

import { answerConsent } from '@/consents/consents'
import { ConsentStep } from '@/consents/consent-step'
import { useDatabase } from '@/db/context'
import { sendsEvents } from '@/product-events/posthog'
import { inSetup, noteSetupEnded, stepOf } from '@/setup/steps'
import { BulletList } from '@/ui/bullet-list'
import { Button } from '@/ui/button'
import { ButtonPair } from '@/ui/button-pair'
import { Text } from '@/ui/text'

const LEARNS = [
  'Which screens you open',
  'That you signed in, connected Intervals.icu, or that an import finished',
  'That you accepted a plan, or accepted or declined a Proposal',
  'That you sent the Coach a message, never what you wrote',
  'That you opened the app on a workout day, and whether you kept a week',
  'Whether you added the Today widget, and in which sizes',
]

const NEVER = [
  'Sleep, heart rate, HRV, pain or any other health value',
  'Your workouts, or what you and the Coach write',
  'Your name, your email or where you are',
]

/**
 * Setup's last step: whether TrainWise may learn how the Athlete uses the
 * app. Refusing is as easy as allowing, so both buttons weigh the same and
 * neither is chosen for them. Asked once, and never again after either
 * answer; an Athlete who set up before this sees it once at launch.
 */
export default function SetupAppUseScreen() {
  const db = useDatabase()
  const { userId } = useAuth()
  const setUpBefore = userId == null || !inSetup(userId)
  const answer = (agreed: boolean) => {
    answerConsent(db, 'app use', agreed)
    if (userId != null) noteSetupEnded(userId)
    void sendsEvents()
  }

  return (
    <ConsentStep
      testID="setup-app-use"
      step={setUpBefore ? undefined : stepOf(6)}
      title="Can TrainWise learn how you use the app?"
      lead={
        setUpBefore
          ? 'Until now this followed your iPhone’s tracking setting. Now TrainWise asks you, and learns nothing until you answer.'
          : undefined
      }
      buttons={
        <ButtonPair>
          <Button
            testID="app-use-no"
            variant="outline"
            label="Don’t allow"
            onPress={() => answer(false)}
          />
          <Button
            testID="app-use-yes"
            variant="outline"
            label="Allow"
            onPress={() => answer(true)}
          />
        </ButtonPair>
      }
    >
      <Text>
        Seeing which parts of the app people use, and which they skip, shows
        TrainWise what to make better. Your plan and the Coach work the same
        either way.
      </Text>
      <BulletList title="What it learns, if you allow it" items={LEARNS} />
      <BulletList title="Never included" items={NEVER} />
      <Text variant="caption">
        This goes to PostHog, an analytics service in the EU, with your account
        ID, the app’s version and your phone’s system, language and time zone.
        Either way, PostHog gets your account ID for experiments, which let some
        athletes try a new feature first. Change your answer any time in
        Privacy.
      </Text>
    </ConsentStep>
  )
}
