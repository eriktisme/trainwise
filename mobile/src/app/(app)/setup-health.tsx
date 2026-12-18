import { useAuth } from '@clerk/expo'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'

import { useAvailability } from '@/availability/availability-form'
import { answerConsent } from '@/consents/consents'
import { ConsentStep } from '@/consents/consent-step'
import { useDatabase } from '@/db/context'
import { noteSetupBegan, stepOf } from '@/setup/steps'
import { BulletList } from '@/ui/bullet-list'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

const USES = [
  'Your activities, with heart rate and power',
  'Your sleep, resting heart rate and HRV',
  'Pain, illness and injuries you report, your Check-in answers, and how each workout felt',
]

const HAPPENS = [
  'It plans your training, judges your Readiness and shows your progress. Nothing else.',
  'It is kept on your phone and in TrainWise’s database in the EU.',
  'The Coach is an AI that runs on Claude, by Anthropic, a US company. TrainWise asks you separately before anything goes there.',
  'To withdraw your agreement, delete your account. That erases everything TrainWise keeps about you.',
]

/**
 * Setup's first step: what TrainWise uses of the Athlete's training and
 * health data, and why, agreed to before anything is read. An Athlete who
 * set up before this was asked sees it once at launch, without the step bar.
 * Not now waits here, since TrainWise cannot plan without the data.
 */
export default function SetupHealthScreen() {
  const db = useDatabase()
  const { userId } = useAuth()
  // Availability is Setup's fifth step, so an Athlete who has it set up before this step existed.
  const setUpBefore = useAvailability() !== undefined
  const [waiting, setWaiting] = useActionState(
    (_: boolean, next: boolean) => next,
    false
  )

  if (waiting)
    return (
      <ConsentStep
        testID="health-data-waits"
        title={setUpBefore ? 'Your plan waits here' : 'Setup waits here'}
        buttons={
          <>
            <Button
              testID="read-again"
              label="Read it again"
              onPress={() => startTransition(() => setWaiting(false))}
            />
            <Button
              testID="leave-trainwise"
              variant="outline"
              label="Leave TrainWise"
              onPress={() => router.push('/leave-trainwise')}
            />
          </>
        }
      >
        <Text>
          {setUpBefore
            ? 'Nothing new comes in until you agree, so your plan stops adapting. What you already have stays.'
            : 'TrainWise has read none of your training or health data. It plans from that data, so Setup can’t go on until you agree.'}
        </Text>
      </ConsentStep>
    )

  return (
    <ConsentStep
      testID="setup-health"
      step={setUpBefore ? undefined : stepOf(1)}
      title={
        setUpBefore
          ? 'TrainWise now asks first'
          : 'Your training and health data'
      }
      buttons={
        <>
          <Button
            testID="agree-health-data"
            label="I agree"
            onPress={() => {
              if (!setUpBefore && userId != null) noteSetupBegan(userId)
              answerConsent(db, 'health data', true)
            }}
          />
          <Button
            testID="not-now"
            variant="outline"
            label="Not now"
            onPress={() => startTransition(() => setWaiting(true))}
          />
        </>
      }
    >
      <Text>
        {setUpBefore
          ? 'You already train with TrainWise. From now on it needs your clear yes to use your health data. Until you answer, nothing new is imported and Apple Health is not read. What TrainWise already has stays as it is.'
          : 'TrainWise builds your plan from how you train and how you recover, and some of that is health data.'}
      </Text>
      <BulletList title="What TrainWise uses" items={USES} />
      <BulletList title="What happens with it" items={HAPPENS} />
    </ConsentStep>
  )
}
