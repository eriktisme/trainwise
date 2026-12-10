import { and, eq, ne, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import {
  isPlausible,
  MEASURE_RULES,
  MEASURES,
  type Measure,
  type ProviderWellnessDay,
  type WellnessSource,
} from '../domain/wellness'
import { measures } from './tables'

const DAY = /^\d{4}-\d{2}-\d{2}$/

interface Row {
  readonly day: string
  readonly measure: Measure
  readonly value: number
  readonly unit: string
  readonly plausible: boolean
}

const rowsOf = (from: string, days: readonly ProviderWellnessDay[]): Row[] =>
  days.flatMap(({ day, measures: values }) =>
    DAY.test(day) && day >= from
      ? MEASURES.flatMap((measure) => {
          const value = values[measure]
          return value === undefined || !Number.isFinite(value)
            ? []
            : [
                {
                  day,
                  measure,
                  value,
                  unit: MEASURE_RULES[measure].unit,
                  plausible: isPlausible(measure, value),
                },
              ]
        })
      : []
  )

/**
 * Makes what is stored from `source` for every day from `from` on what the
 * Provider holds: each value added, or replaced once corrected, and each one
 * the Provider no longer has removed. A value unchanged keeps its row as it
 * was, so a repeat changes nothing. One statement whatever the number of
 * days, since an Import's history can hold thousands. Answers how many
 * values changed.
 */
export const recordWellnessFrom = async (
  { tx, athleteId }: AthleteScope,
  source: WellnessSource,
  from: string,
  days: readonly ProviderWellnessDay[]
): Promise<number> => {
  const rows = JSON.stringify(rowsOf(from, days))
  const changed = await tx.execute<{ changed: number }>(sql`
    with incoming as (
      select * from jsonb_to_recordset(${rows}::jsonb)
        as t(day date, measure wellness.measure, value double precision, unit text, plausible boolean)
    ), upserted as (
      insert into ${measures} (athlete_id, provider, account, day, measure, value, unit, plausible)
      select ${athleteId}, ${source.provider}, ${source.account}, day, measure, value, unit, plausible
      from incoming
      on conflict (athlete_id, provider, day, measure) do update
        set account = excluded.account, value = excluded.value, unit = excluded.unit,
            plausible = excluded.plausible, changed_at = now()
        where (measures.account, measures.value, measures.unit, measures.plausible)
          is distinct from (excluded.account, excluded.value, excluded.unit, excluded.plausible)
      returning 1
    ), removed as (
      delete from ${measures} stored
      where stored.athlete_id = ${athleteId}
        and stored.provider = ${source.provider}
        and stored.day >= ${from}::date
        and not exists (
          select 1 from incoming
          where incoming.day = stored.day and incoming.measure = stored.measure
        )
      returning 1
    )
    select ((select count(*) from upserted) + (select count(*) from removed))::int as changed
  `)
  return changed.rows[0]?.changed ?? 0
}

/** Removes what another account at the same Provider sent, once the Athlete connects a different one. */
export const removeWellnessOfOtherAccounts = async (
  { tx, athleteId }: AthleteScope,
  source: WellnessSource
): Promise<void> => {
  await tx
    .delete(measures)
    .where(
      and(
        eq(measures.athleteId, athleteId),
        eq(measures.provider, source.provider),
        ne(measures.account, source.account)
      )
    )
}
