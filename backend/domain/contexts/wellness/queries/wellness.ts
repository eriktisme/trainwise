import { and, asc, eq, gte, lte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { WellnessDay } from '../domain/wellness'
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
