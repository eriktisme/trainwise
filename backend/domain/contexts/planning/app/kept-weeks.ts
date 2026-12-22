import type { PlannedDay } from '@/domain/contexts/training'

import { weekOf } from '../domain/forecast'
import {
  type ForecastAtJudgement,
  judgeWeek,
  type KeptWeek,
  lastSundayClosed,
} from '../domain/kept-week'
import { daysBefore } from '../domain/season-plan'

/** The Athlete's Kept Week judgements, each made once and never changed. */
export interface AthletesKeptWeeks {
  /** The Monday of the last Week judged, or null before any. */
  readonly lastJudged: () => Promise<string | null>
  /** Keeps each judgement, leaving one already kept for its Week as it was. */
  readonly keep: (weeks: readonly KeptWeek[]) => Promise<void>
}

export interface KeptWeekPorts {
  readonly keptWeeks: AthletesKeptWeeks
  readonly now: () => Date
  /** The Athlete's IANA zone, or null while their phone has sent none. */
  readonly timeZone: () => Promise<string | null>
  /** The days an approved Season Plan covers from `from` to `until`, both included, each with its Workouts. */
  readonly daysPlanned: (
    from: string,
    until: string
  ) => Promise<readonly PlannedDay[]>
  /** The Training Load done on each day from `from` to `until`, both included, by day, where the Athlete was. */
  readonly loadDone: (
    from: string,
    until: string
  ) => Promise<ReadonlyMap<string, number>>
  /** Each Goal Event's latest stored Forecast of today, which the Weekly Review compares with. */
  readonly forecastsNow: () => Promise<readonly ForecastAtJudgement[]>
  /** The days each Interruption runs, `endsOn` null while it runs until cleared. */
  readonly interruptions: () => Promise<
    readonly { readonly startsOn: string; readonly endsOn: string | null }[]
  >
  /** Tells the rest of TrainWise of each Week judged as it closed. */
  readonly announce: (weeks: readonly KeptWeek[]) => Promise<void>
}

// Before any Goal Event TrainWise accepts, so a first judgement reads every Week a plan covered.
const EARLIEST = '2000-01-01'

/*
 * Judges every Week closed since the last one judged that an approved
 * Season Plan covered, and keeps each judgement for good, so an Activity
 * arriving after its Week closed never changes it. A Week closes at 04:00
 * on the Monday after it, where the Athlete is, and keeps the Forecasts as
 * they stand then, so a Sunday Activity synced late still counts in them.
 * Announces only Weeks judged as they closed: the first time, it judges the
 * Athlete's history too, and of that only the Week just ended is news.
 * Answers the Weeks judged.
 */
export const closeWeeks = async (ports: KeptWeekPorts): Promise<KeptWeek[]> => {
  const until = lastSundayClosed(ports.now(), await ports.timeZone())
  const last = await ports.keptWeeks.lastJudged()
  const from = last === null ? EARLIEST : daysBefore(last, -7)
  if (from > until) return []
  const days = await ports.daysPlanned(from, until)
  const [first] = days
  if (first === undefined) return []
  const done = await ports.loadDone(first.date, until)
  const interruptions = await ports.interruptions()
  const weeks = new Map<string, PlannedDay[]>()
  for (const day of days)
    weeks.set(weekOf(day.date), [...(weeks.get(weekOf(day.date)) ?? []), day])
  const judged = [...weeks].map(([monday, inWeek]) =>
    judgeWeek(
      monday,
      inWeek.map(({ date, workouts }) => ({
        date,
        plannedLoad: workouts.reduce(
          (sum, { trainingLoad }) => sum + (trainingLoad ?? 0),
          0
        ),
        doneLoad: done.get(date) ?? 0,
        interrupted: interruptions.some(
          ({ startsOn, endsOn }) =>
            startsOn <= date && (endsOn === null || date <= endsOn)
        ),
      }))
    )
  )
  const forecasts = await ports.forecastsNow()
  const kept = judged.map((week) => ({ ...week, forecasts }))
  await ports.keptWeeks.keep(kept)
  await ports.announce(
    last === null ? kept.filter((week) => week.weekOf === weekOf(until)) : kept
  )
  return kept
}
