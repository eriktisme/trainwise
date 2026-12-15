import type { PhoneMeasure } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { startTransition, useActionState } from 'react'
import { Alert, View } from 'react-native'

import {
  type AppleHealthState,
  type Received,
  turnOffAppleHealth,
  turnOnAppleHealth,
  useAppleHealth,
} from '@/apple-health/apple-health'
import {
  HEALTH_MEASURES,
  missingNote,
  receivedLine,
} from '@/apple-health/describe'
import { useDatabase } from '@/db/context'
import { formatDate } from '@/format/format'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { useProviderBackLink } from '@/providers/back-link'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

type Action = 'on' | 'off'

/** What TrainWise does with Apple Health, said once on the screen that turns it on. */
const HEALTH_ACCESS =
  'TrainWise only reads, never writes, and sends one summary a day of each, never the measurements themselves, to the account signed in here. It reads when you open the app and when iOS lets it update in the background, which iOS decides, so it can be later.'

/** Which source Readiness takes, as the Training Engine chooses it. */
const WHICH_WINS =
  'When Intervals.icu and Apple Health both have a morning, Readiness uses Intervals.icu, unless only Apple Health has the two weeks it needs to compare. Where the two differ by a lot, Readiness says so.'

/** Whether this phone reads Apple Health, what has arrived from it, and the way to turn it on or off. */
export default function AppleHealthScreen() {
  const backLink = useProviderBackLink()
  const db = useDatabase()
  const { state, received, sending } = useAppleHealth()
  const [failed, act, busy] = useActionState(
    async (_: Action | null, action: Action): Promise<Action | null> => {
      try {
        if (action === 'off') await turnOffAppleHealth(db)
        else {
          await turnOnAppleHealth(db)
          void updateNow(db)
        }
        return null
      } catch (error) {
        // Such as a build without the HealthKit entitlement, which no restart fixes.
        Sentry.captureException(error)
        return action
      }
    },
    null
  )
  const confirmOff = () =>
    Alert.alert(
      'Turn off Apple Health?',
      'TrainWise stops reading and sending. What it has already received stays, and Readiness goes on using it for the days it covers.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: () => startTransition(() => act('off')),
        },
      ]
    )

  return (
    <View testID="apple-health" className="flex-1 bg-background">
      <Screen title="Apple Health" {...backLink}>
        {failed === null ? null : (
          <ErrorState
            title={`Apple Health could not be turned ${failed}`}
            message="Nothing changed, and TrainWise has a record of what went wrong. Try again in a moment."
          />
        )}
        <Source
          state={state}
          received={received}
          sending={sending}
          busy={busy}
          turnOn={() => startTransition(() => act('on'))}
          turnOff={confirmOff}
        />
        {state.status === 'unavailable' ? null : (
          <>
            <Text variant="caption">{WHICH_WINS}</Text>
            <Text variant="caption">{HEALTH_ACCESS}</Text>
          </>
        )}
      </Screen>
    </View>
  )
}

function Source({
  state,
  received,
  sending,
  busy,
  turnOn,
  turnOff,
}: {
  readonly state: AppleHealthState
  readonly received: Partial<Record<PhoneMeasure, Received>>
  readonly sending: boolean
  readonly busy: boolean
  readonly turnOn: () => void
  readonly turnOff: () => void
}) {
  const today = useToday()
  if (state.status === 'unavailable')
    return (
      <Card>
        <Text variant="heading">Not on this phone</Text>
        <Text variant="caption">
          Apple Health is only on an iPhone. Readiness works from Intervals.icu
          here.
        </Text>
      </Card>
    )

  const on = state.status === 'on'
  const note = on && !busy ? missingNote(received, sending) : undefined
  return (
    <Card>
      <View className="gap-1">
        <Text variant="heading">
          {on ? 'On' : state.status === 'off' ? 'Off' : 'Not on'}
        </Text>
        <Text variant="caption">
          {state.status === 'not asked'
            ? 'Turn it on so Readiness can judge your mornings from what your iPhone and watch record, even when Intervals.icu has none. iOS then asks which of these TrainWise may read.'
            : state.status === 'off'
              ? `Since ${formatDate(state.since)}, TrainWise reads nothing from Apple Health. What it received before stays, and Readiness uses it for the days it covers.`
              : `Since ${formatDate(state.since)}`}
        </Text>
      </View>
      <View testID="health-measures">
        {HEALTH_MEASURES.map(({ measure, name, why }, index) => (
          <ListRow
            key={measure}
            testID={`health-${measure.replaceAll(' ', '-')}`}
            title={name}
            detail={why}
            value={
              on ? receivedLine(measure, received[measure], today) : undefined
            }
            last={index === HEALTH_MEASURES.length - 1}
          />
        ))}
      </View>
      {note === undefined ? null : (
        <Text testID="health-missing" variant="caption">
          {note}
        </Text>
      )}
      {busy ? (
        <LoadingState label="Waiting for Apple Health" />
      ) : on ? (
        <Button
          testID="turn-off-apple-health"
          label="Turn off Apple Health"
          variant="outline"
          onPress={turnOff}
        />
      ) : (
        <Button
          testID="turn-on-apple-health"
          label={
            state.status === 'off' ? 'Turn on again' : 'Turn on Apple Health'
          }
          onPress={turnOn}
        />
      )}
    </Card>
  )
}
