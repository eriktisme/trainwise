import type { ReactNode } from 'react'
import { Alert, View } from 'react-native'

import { gotNoAnswer } from '@/api/status'
import { answerConsent, readWaiting, useConsents } from '@/consents/consents'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import { sendsEvents } from '@/product-events/posthog'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { SwitchRow } from '@/ui/switch-row'
import { Text } from '@/ui/text'

// Offline with the answer not yet sent, so it is not in force yet.
const readAppUseUnsent = (db: Database): boolean =>
  gotNoAnswer(db.select().from(updateState).get()?.failure) &&
  readWaiting(db, 'app use')

const UNSENT_TABLES = [updateState, outbox]

function Section({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactNode
}) {
  return (
    <View className="gap-1">
      <Text variant="label" tone="muted" accessibilityRole="header">
        {label}
      </Text>
      {children}
    </View>
  )
}

/**
 * What TrainWise uses and sends, and the Athlete's answer to each: their
 * training and health data, which only deleting the account withdraws; the
 * Coach, which sends what it needs to Anthropic; and learning how they use
 * the app. Each change saves at once, as a Command, so it works offline.
 */
export default function PrivacyScreen() {
  const db = useDatabase()
  const consents = useConsents()
  const unsent = useLiveQuery(readAppUseUnsent, UNSENT_TABLES)
  const coachOn = consents.coach === true
  const appUseOn = consents.appUse === true

  const setCoach = (on: boolean) => {
    if (on) {
      answerConsent(db, 'coach', true)
      return
    }
    Alert.alert(
      'Turn the Coach off?',
      'Nothing more goes to Anthropic: no answers, no Workout Reviews and no Proposals from the Coach. Your Conversations stay in TrainWise, and your plan still adapts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: () => answerConsent(db, 'coach', false),
        },
      ]
    )
  }
  const setAppUse = (on: boolean) => {
    answerConsent(db, 'app use', on)
    void sendsEvents()
  }

  return (
    <Screen title="Privacy" back="Home">
      <View testID="privacy" className="gap-6">
        <Section label="Training and health data">
          <ListRow testID="health-data-agreed" title="Agreed" last />
          <Text variant="caption">
            Needed to plan your training. Deleting your account withdraws your
            agreement and erases everything.
          </Text>
        </Section>
        <Section label="The Coach">
          <SwitchRow
            testID="coach-consent"
            label="The Coach"
            detail="An AI on Claude by Anthropic"
            value={coachOn}
            onChange={setCoach}
          />
        </Section>
        <Section label="App use">
          <SwitchRow
            testID="app-use-consent"
            label="Let TrainWise learn how you use the app"
            detail={
              appUseOn
                ? 'Which screens you open and a few things you do. Never health data.'
                : undefined
            }
            value={appUseOn}
            onChange={setAppUse}
          />
          {unsent ? (
            <Text testID="app-use-unsent" variant="caption">
              Saved on this phone. It takes effect once TrainWise can be
              reached.
            </Text>
          ) : null}
        </Section>
      </View>
    </Screen>
  )
}
