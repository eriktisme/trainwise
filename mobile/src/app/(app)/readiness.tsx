import { View } from 'react-native'

import { useAppleHealth } from '@/apple-health/apple-health'
import { conditionOf } from '@/condition/condition'
import { readTraining, TRAINING_TABLES } from '@/condition/training'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { shownToday } from '@/readiness/describe'
import { healthOf } from '@/readiness/readiness-card'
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
import { Screen } from '@/ui/screen'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'

const UPDATE_TABLES = [updateState]

const readUpdate = (db: Database) => db.select().from(updateState).get()

/** Readiness, part by part, against the Athlete's Usual Range, read from the phone so it opens offline. */
export default function ReadinessScreen() {
  const db = useDatabase()
  const readiness = useLiveQuery(readReadiness, READINESS_TABLES)
  const wellness = useLiveQuery(readWellness, WELLNESS_TABLES)
  const training = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const today = useToday()
  const status = useAppleHealth().state.status
  if (readiness === undefined) {
    const retry = () => void updateNow(db)
    const state = screenState(false, update)
    return (
      <Screen title="Readiness" back="Home">
        {state === 'loading' ? (
          <LoadingState label="Bringing in your Readiness" />
        ) : state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring in your Readiness. After that it opens on this phone with no signal."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <ErrorState
            title="Your Readiness did not come in"
            message="TrainWise could not reach its server. Trying again usually works."
            onRetry={retry}
          />
        ) : (
          <EmptyState
            title="No Readiness yet"
            message="Readiness comes with the next update, from your sleep, resting heart rate, HRV and Form."
          />
        )}
      </Screen>
    )
  }
  return (
    <Screen title="Readiness" back="Home">
      <View className="gap-1">
        <LastUpdatedLine />
      </View>
      <ReadinessDetail
        readiness={readiness}
        wellness={wellness}
        conditions={conditionOf(training, today)}
        today={shownToday(readiness.day, dayOf(today))}
        health={healthOf(status)}
      />
    </Screen>
  )
}
