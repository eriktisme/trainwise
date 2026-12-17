import type { ThresholdSport } from '@repo/contracts'

import { useLiveQuery } from '@/db/live-query'
import { activities, goalEvents } from '@/db/schema'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { readGoalEvents } from '@/goal-events/rows'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import {
  readThresholdHistory,
  THRESHOLD_HISTORY_TABLES,
} from '@/thresholds/history'
import {
  readThresholdReminders,
  THRESHOLD_PROPOSAL_TABLES,
} from '@/thresholds/proposals'
import { readThresholds, THRESHOLD_TABLES } from '@/thresholds/read'
import { useToday } from '@/time-off/today'
import type { PhoneDatabase } from '@/update/update'

import {
  easyPaceSign,
  forecastSign,
  type Sign,
  signSport,
  thresholdFact,
  thresholdSign,
} from './getting-fitter'
import { nextGoalEvent } from './sections'

const readRuns = (db: PhoneDatabase) =>
  db
    .select({
      sport: activities.sport,
      startedAt: activities.startedAt,
      averageHeartRate: activities.averageHeartRate,
      workoutId: activities.workoutId,
      paceByHeartRate: activities.paceByHeartRate,
    })
    .from(activities)
    .all()

const RUN_TABLES = [activities]
const GOAL_EVENT_TABLES = [goalEvents]

/** The signs that the athlete got fitter, in the screen's order, and the month's Threshold fact for the headline. */
export const useGettingFitter = (): {
  readonly signs: readonly Sign[]
  /** The Sport they follow, whose colour they draw in. */
  readonly sport: ThresholdSport
  readonly thresholdFact: string | undefined
} => {
  const today = useToday()
  const history = useLiveQuery(readThresholdHistory, THRESHOLD_HISTORY_TABLES)
  const approvals = useLiveQuery(
    readThresholdReminders,
    THRESHOLD_PROPOSAL_TABLES
  )
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const runs = useLiveQuery(readRuns, RUN_TABLES)
  const thresholds = useLiveQuery(readThresholds, THRESHOLD_TABLES)

  const next = nextGoalEvent(events, today)
  const sport = signSport(next, history)
  const forecast = next === undefined ? undefined : forecasts.get(next.id)
  const kinds = new Map(
    (plans.current?.phases ?? []).flatMap(({ weeks }) =>
      weeks.flatMap(({ workouts }) =>
        workouts.flatMap(({ id, kind }) =>
          id === undefined ? [] : [[id, kind] as const]
        )
      )
    )
  )
  const zones =
    thresholds?.sports.find((each) => each.sport === 'running')
      ?.heartRateZones ?? []

  const signs = [
    thresholdSign({ sport, history, approvals, today }),
    next === undefined || typeof forecast !== 'object'
      ? undefined
      : forecastSign({ event: next, history: forecast.history, today }),
    sport === 'running'
      ? easyPaceSign({ runs, kinds, zones, today })
      : undefined,
  ].filter((sign) => sign !== undefined)
  return { signs, sport, thresholdFact: thresholdFact(sport, history, today) }
}
