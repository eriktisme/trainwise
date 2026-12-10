import { MOST_RACE_WEEKS, RaceWeek as PhoneRaceWeek } from '@repo/contracts'

import { type KeyedRaceWeek, workoutIdOf } from '@/domain/contexts/planning'
import { log } from '@/domain/platform/log'

/** Each Race Week as the phone keeps it, its Taper's Workouts named by their IDs; the soonest, as many as the contract allows. */
export const raceWeeksForPhone = (
  weeks: readonly KeyedRaceWeek[],
  athleteId: string
): PhoneRaceWeek[] =>
  weeks.slice(0, MOST_RACE_WEEKS).flatMap((week) => {
    const parsed = PhoneRaceWeek.safeParse({
      goalEventId: week.goalEventId,
      date: week.date,
      daysToGo: week.daysToGo,
      expectedMinutes: week.expectedMinutes,
      pacing: week.pacing.map((pacing) =>
        pacing.sport === 'running'
          ? {
              ...pacing,
              zone: pacing.zone?.number ?? null,
              zoneKind: pacing.zone?.kind ?? null,
              hours: [],
              beyondMinimumBand: false,
            }
          : {
              sport: pacing.sport,
              target: pacing.target,
              by: pacing.by,
              finishSeconds: pacing.finishSeconds,
              secondsPerKm: null,
              heartRate: null,
              zone: null,
              zoneKind: null,
              splits: [],
              hours: pacing.hours.map(({ zone, ...cap }) => ({
                ...cap,
                zone: zone?.number ?? null,
                zoneKind: zone?.kind ?? null,
              })),
              beyondMinimumBand: pacing.beyondMinimumBand,
            }
      ),
      taper: week.taper.map((key) => workoutIdOf(athleteId, key)),
      fuelling: week.fuelling,
      confirm: week.confirm,
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent.
    log({
      service: 'api',
      event: 'race week not sent',
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
