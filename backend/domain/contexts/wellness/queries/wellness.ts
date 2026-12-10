import { and, asc, eq, gte, lte, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Measure, WellnessDay } from '../domain/wellness'
import { measures } from '../adapters/tables'

/** The Athlete's Wellness of each day from `from` to `to`, both included, oldest first; a day with none is left out. */
export const wellnessOf = async (
  { tx, athleteId }: AthleteScope,
  { from, to }: { readonly from: string; readonly to: string }
): Promise<WellnessDay[]> => {
  const rows = await tx
    .select({
      day: measures.day,
      measure: measures.measure,
      value: measures.value,
      unit: measures.unit,
      plausible: measures.plausible,
      provider: measures.provider,
    })
    .from(measures)
    .where(
      and(
        eq(measures.athleteId, athleteId),
        gte(measures.day, from),
        lte(measures.day, to)
      )
    )
    .orderBy(asc(measures.day), asc(measures.measure), asc(measures.provider))
  const days = new Map<string, WellnessDay['values'][number][]>()
  for (const { day, ...value } of rows) {
    const values = days.get(day) ?? []
    values.push(value)
    days.set(day, values)
  }
  return [...days].map(([day, values]) => ({ day, values }))
}

/** Whether a Provider sent the Athlete any of `measure` for a day from `from` to `to`, both included; it reads the primary key only. */
export const hasMeasure = async (
  { tx, athleteId }: AthleteScope,
  {
    provider,
    measure,
    from,
    to,
  }: {
    readonly provider: string
    readonly measure: Measure
    readonly from: string
    readonly to: string
  }
): Promise<boolean> => {
  const [row] = await tx
    .select({ found: sql<boolean>`true` })
    .from(measures)
    .where(
      and(
        eq(measures.athleteId, athleteId),
        eq(measures.provider, provider),
        gte(measures.day, from),
        lte(measures.day, to),
        eq(measures.measure, measure)
      )
    )
    .limit(1)
  return row !== undefined
}

/** How many days the Readiness screen shows of each part, today included. */
export const WELLNESS_WEEK_DAYS = 7

/** The Athlete's Wellness of the week up to `day`, both included, oldest first, as the Readiness screen shows it. */
export const wellnessWeekOf = (athlete: AthleteScope, day: string) =>
  wellnessOf(athlete, {
    from: new Date(
      Date.parse(`${day}T00:00:00Z`) - (WELLNESS_WEEK_DAYS - 1) * 86_400_000
    )
      .toISOString()
      .slice(0, 10),
    to: day,
  })
