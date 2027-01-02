import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'
import { useAppleHealth } from '@/apple-health/apple-health'
import { conditionOf } from '@/condition/condition'
import { readTraining, TRAINING_TABLES } from '@/condition/training'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { useTodayPlanned } from '@/home/today-plan'
import { dayOf } from '@/plan/days'
import { healthOf } from '@/readiness/readiness-word'
import { ReadinessDetail } from '@/readiness/readiness-view'
import {
  READINESS_TABLES,
  readReadiness,
  readWellness,
  WELLNESS_TABLES,
} from '@/readiness/rows'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Screen } from '@/ui/screen'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'
import { EmptyState, ErrorState } from '@/ui/states'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

/** Readiness, part by part, against the Athlete's Usual Range, read from the phone so it opens offline. */
export default function ReadinessScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const back = from ?? 'Home'
  const db = useDatabase()
  const readiness = useLiveQuery(readReadiness, READINESS_TABLES)
  const wellness = useLiveQuery(readWellness, WELLNESS_TABLES)
  const training = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const today = useToday()
  const status = useAppleHealth().state.status
  const planned = useTodayPlanned(dayOf(today))
  if (readiness === undefined) {
    const retry = () => void updateNow(db)
    const state = screenState(false, update)
    return (
      <Screen title="Readiness" back={back}>
        <Waiting
          waiting={state === 'loading'}
          placeholder={
            <Placeholder label="Bringing in your Readiness">
              <View className="gap-4">
                <PlaceholderBlock className="h-8 w-40" />
                <PlaceholderBlock className="h-4 w-60" />
                <PlaceholderBlock className="h-24 w-full" />
                <PlaceholderBlock className="h-24 w-full" />
                <PlaceholderBlock className="h-24 w-full" />
              </View>
            </Placeholder>
          }
          longer="Bringing in your Readiness is taking longer than usual. It shows here once it arrives."
        >
          {state === 'offline' ? (
            <ErrorState
              title="No signal yet"
              message="TrainWise needs signal once to bring in your Readiness. After that it opens on this phone with no signal."
              onRetry={retry}
            />
          ) : state === 'failed' ? (
            <UpdateFailed
              title="Your Readiness did not come in"
              onRetry={retry}
            />
          ) : (
            <EmptyState
              title="No Readiness yet"
              message="Readiness comes with the next update, from your sleep, resting heart rate, HRV and Form."
            />
          )}
        </Waiting>
      </Screen>
    )
  }
  return (
    <Screen title="Readiness" back={back}>
      {/* The detail opens with when Readiness was worked out, as Home's card says it, so a plain "Updated at" would be a second time; offline or saving still shows. */}
      <LastUpdatedLine />
      <ReadinessDetail
        readiness={readiness}
        wellness={wellness}
        conditions={conditionOf(training, today)}
        today={dayOf(today)}
        planned={planned}
        health={healthOf(status)}
      />
    </Screen>
  )
}
