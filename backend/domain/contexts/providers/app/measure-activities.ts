import type {
  ActivityToMeasure,
  BestEffort,
  MeasuredActivity,
  PowerCurvePoint,
} from '@/domain/contexts/training'
import { log } from '@/domain/platform/log'

import { deviceNameOf, elevationGainOf, PAGE_SIZE } from '../domain/import'
import {
  heartRateDriftOf,
  type IntervalsStreams,
  paceByHeartRateOf,
} from '../domain/measures'
import { NO_TIME_IN_ZONES, timeInZonesOf } from '../domain/time-in-zones'
import {
  type AskIntervalsPorts,
  type Asking,
  askIntervals,
  type IntervalsAnswer,
} from './ask-intervals'
import type { IntervalsActivitiesApi, RequestBudget } from './import'

interface CurvesRequest {
  readonly accessToken: string
  readonly providerAthleteId: string
  readonly oldest: string
  readonly newest: string
}

export interface IntervalsMeasuresApi {
  /** Each ride's power curve between two local days, both included, by its Intervals.icu ID. */
  readonly powerCurves: (
    request: CurvesRequest
  ) => Promise<IntervalsAnswer<ReadonlyMap<string, PowerCurvePoint[]>>>
  /** Each run's Best Efforts between two local days, both included, by its Intervals.icu ID; null when Intervals.icu refused or answered in a shape it does not know. */
  readonly paceCurves: (
    request: CurvesRequest
  ) => Promise<IntervalsAnswer<ReadonlyMap<string, BestEffort[]> | null>>
  /** One Activity's streams, or null once Intervals.icu no longer has it. */
  readonly streams: (request: {
    readonly accessToken: string
    readonly activityId: string
  }) => Promise<IntervalsAnswer<IntervalsStreams | null>>
}

/** The request budget's background lane, which also says how long until its daily share has room for a whole message. */
export interface BackgroundBudget extends RequestBudget {
  /** Zero when there is room now; a wait rather than a time, so another clock never makes room look late. */
  readonly roomInMs: (requests: number) => Promise<number>
}

export interface MeasureActivitiesPorts extends AskIntervalsPorts {
  readonly budget: BackgroundBudget
  readonly intervals: Pick<IntervalsActivitiesApi, 'listActivities'> &
    IntervalsMeasuresApi
  /** The newest Activities still to be measured, as the Athlete. */
  readonly toMeasure: (limit: number) => Promise<ActivityToMeasure[]>
  /** Stores what was found, as the Athlete, only while the Connection made at `connectedAt` still stands. */
  readonly write: (
    connectedAt: Date,
    measured: readonly MeasuredActivity[]
  ) => Promise<void>
}

// A list of this many is one request, far under a page, so every one of them is in it.
export const MEASURED_AT_ONCE = 100
// A run's streams are a request each, so a message asks for this many at most.
export const STREAMS_AT_ONCE = 10
// The most one message sends: a list, a set of power curves, a set of pace curves and the streams.
const REQUESTS_AT_ONCE = STREAMS_AT_ONCE + 3
// A run with no Best Efforts whose pace curves fail waits to be measured again, at least each night, so an outage passes; after this many failures it keeps none, so one Intervals.icu always refuses never holds a year of bests back for good.
export const PACE_TRIES = 3
// Analytics looks back a year at most, so an older run's streams would never be shown.
const PACE_WITHIN_MS = 366 * 24 * 60 * 60 * 1000
// A Forecast reads heart-rate drift only from the last six weeks, so an older ride's streams would never be read.
const DRIFT_WITHIN_MS = 43 * 24 * 60 * 60 * 1000
// A ride shorter than this is no long session, so its drift would never be read.
const LONG_RIDE_SECONDS = 90 * 60

export type MeasuringActivities =
  | { readonly outcome: 'measured'; readonly more: boolean }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

// A run's for its pace at each heart rate and its drift; a long ride's with power, for its drift.
const needsStreams = (activity: ActivityToMeasure, now: number) =>
  !activity.onlyZones &&
  activity.averageHeartRate !== null &&
  (activity.sport === 'running'
    ? now - activity.startedAt.getTime() <= PACE_WITHIN_MS
    : activity.sport === 'cycling' &&
      activity.averagePower !== null &&
      activity.durationSeconds >= LONG_RIDE_SECONDS &&
      now - activity.startedAt.getTime() <= DRIFT_WITHIN_MS)

const needsPower = (activity: ActivityToMeasure) =>
  !activity.onlyZones &&
  activity.sport === 'cycling' &&
  activity.averagePower !== null

const isRun = (activity: ActivityToMeasure) =>
  !activity.onlyZones && activity.sport === 'running'

const BEST_20_MINUTES = 1200

// The newest waiting, up to the most one message asks Intervals.icu about.
const batchOf = (
  waiting: readonly ActivityToMeasure[],
  now: number
): ActivityToMeasure[] => {
  const batch: ActivityToMeasure[] = []
  let streams = 0
  for (const activity of waiting) {
    if (batch.length === MEASURED_AT_ONCE) break
    if (needsStreams(activity, now)) {
      if (streams === STREAMS_AT_ONCE) break
      streams += 1
    }
    batch.push(activity)
  }
  return batch
}

const DAY_MS = 24 * 60 * 60 * 1000

const dayAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// A day wider each side, since an Activity stored without its local day goes by its UTC one, which can be a day off.
const spanOf = (activities: readonly ActivityToMeasure[]) => {
  const days = activities.map((activity) => activity.day).toSorted()
  const first = days[0]
  const last = days.at(-1)
  return first === undefined || last === undefined
    ? { oldest: '', newest: '' }
    : { oldest: dayAfter(first, -1), newest: `${dayAfter(last, 1)}T23:59:59` }
}

/*
 * Works out what a list of Activities never carries, for the newest of the
 * Athlete's Activities still waiting: how far each climbed and on what
 * device, each ride's power curve, each run's Best Efforts and each recent
 * run's pace at each heart rate, and for one measured before, only its time
 * in zones. It asks one list, one set of power curves and one of pace curves
 * for the whole batch, and a run's streams one at a time, so a whole history
 * is a few requests per hundred Activities. Says whether more wait, for
 * another message to carry on with, since a message sends at most 13
 * requests.
 */
export const measureActivities = async (
  ports: MeasureActivitiesPorts
): Promise<MeasuringActivities> => {
  const now = ports.now()
  const waiting = await ports.toMeasure(MEASURED_AT_ONCE + 1)
  const batch = batchOf(waiting, now)
  if (batch.length === 0) return { outcome: 'measured', more: false }
  // Only what is written at the end counts, so a message the share would stop part-way never starts.
  const roomInMs = await ports.budget.roomInMs(REQUESTS_AT_ONCE)
  if (roomInMs > 0)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(roomInMs / 1000),
    }
  const span = spanOf(batch)
  const listed = await askIntervals(
    ports,
    async (accessToken, providerAthleteId) => {
      const page = await ports.intervals.listActivities({
        accessToken,
        providerAthleteId,
        oldest: span.oldest,
        newest: span.newest,
        limit: PAGE_SIZE,
      })
      return page.outcome === 'page'
        ? { outcome: 'answered', value: page.activities }
        : page
    },
    { accountLevel: true }
  )
  if (listed.outcome !== 'answered') return listed
  const rides = batch.filter(needsPower)
  let power: ReadonlyMap<string, PowerCurvePoint[]> = new Map()
  if (rides.length > 0) {
    const asked = await askIntervals(
      ports,
      (accessToken, providerAthleteId) =>
        ports.intervals.powerCurves({
          accessToken,
          providerAthleteId,
          ...spanOf(rides),
        }),
      { accountLevel: true }
    )
    if (asked.outcome !== 'answered') return asked
    power = asked.value
  }
  const runs = batch.filter(isRun)
  // Undefined when Intervals.icu could not answer, so each run keeps the Best Efforts it has.
  let efforts: ReadonlyMap<string, BestEffort[]> | undefined = new Map()
  if (runs.length > 0) {
    const asked = await askIntervals(
      ports,
      (accessToken, providerAthleteId) =>
        ports.intervals.paceCurves({
          accessToken,
          providerAthleteId,
          ...spanOf(runs),
        }),
      { accountLevel: true }
    )
    if (asked.outcome === 'answered') efforts = asked.value ?? undefined
    // A failure, unlike a wait for the budget, would otherwise lose the whole batch on every try.
    else if (
      asked.outcome === 'unavailable' &&
      !('retryAfterSeconds' in asked)
    ) {
      log({ service: 'jobs', event: 'pace curves unavailable' })
      efforts = undefined
    } else return asked
  }
  const streamed = new Map<
    string,
    Pick<MeasuredActivity, 'paceByHeartRate' | 'heartRateDrift'>
  >()
  for (const each of batch.filter((activity) => needsStreams(activity, now))) {
    const asked = await askIntervals(ports, (accessToken) =>
      ports.intervals.streams({
        accessToken,
        activityId: each.providerActivityId,
      })
    )
    // One Intervals.icu will not show is measured without its streams, rather than holding back the rest.
    if (asked.outcome === 'forbidden') continue
    if (asked.outcome !== 'answered') return asked
    const streams = asked.value
    const sport = each.sport === 'running' ? 'running' : 'cycling'
    streamed.set(each.providerActivityId, {
      ...(sport === 'running'
        ? {
            paceByHeartRate:
              streams === null ? null : paceByHeartRateOf(streams),
          }
        : {}),
      heartRateDrift:
        streams === null ? null : heartRateDriftOf(streams, sport),
    })
  }
  const byId = new Map(listed.value.map((each) => [each.id, each]))
  const retried = (activity: ActivityToMeasure) =>
    efforts === undefined && isRun(activity) && !activity.hasBestEfforts
  const givenUp = batch.filter(
    (activity) => retried(activity) && activity.paceTries + 1 >= PACE_TRIES
  ).length
  if (givenUp > 0)
    log({ service: 'jobs', event: 'pace curves given up', count: givenUp })
  await ports.write(
    listed.connection.connectedAt,
    batch.map((activity) => {
      const found = byId.get(activity.providerActivityId)
      const curve = power.get(activity.providerActivityId) ?? null
      return {
        providerActivityId: activity.providerActivityId,
        ...(activity.onlyZones
          ? {}
          : {
              best20MinutePower:
                curve?.find((point) => point.seconds === BEST_20_MINUTES)
                  ?.watts ?? null,
              // An empty list for a ride or run measured with none, so the phone tells it from one not measured yet.
              powerCurve: activity.sport === 'cycling' ? (curve ?? []) : null,
              ...(retried(activity)
                ? activity.paceTries + 1 >= PACE_TRIES
                  ? { bestEfforts: [] }
                  : { paceFailed: true as const }
                : efforts === undefined
                  ? {}
                  : {
                      bestEfforts:
                        activity.sport === 'running'
                          ? (efforts.get(activity.providerActivityId) ?? [])
                          : null,
                    }),
              // Left as stored for one whose streams were not asked for, such as a run older than a year.
              ...streamed.get(activity.providerActivityId),
            }),
        // Left as stored when the list did not hold it, but for time in zones still waiting, which would otherwise be asked for again.
        ...(found === undefined
          ? activity.onlyZones
            ? { timeInZones: NO_TIME_IN_ZONES }
            : {}
          : {
              elevationGainMeters: elevationGainOf(found),
              deviceName: deviceNameOf(found.device_name),
              timeInZones: timeInZonesOf(found, activity.sport),
            }),
      }
    })
  )
  return { outcome: 'measured', more: waiting.length > batch.length }
}
