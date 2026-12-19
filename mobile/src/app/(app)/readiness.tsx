import { useLocalSearchParams } from 'expo-router'
import { useAppleHealth } from '@/apple-health/apple-health'
import { conditionOf } from '@/condition/condition'
import { readTraining, TRAINING_TABLES } from '@/condition/training'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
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
import { Screen } from '@/ui/screen'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'

const UPDATE_TABLES = [updateState]

const readUpdate = (db: Database) => db.select().from(updateState).get()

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
