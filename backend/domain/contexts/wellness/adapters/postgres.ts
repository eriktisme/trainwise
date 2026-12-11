import { and, eq, ne, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import {
  isPlausible,
  MEASURE_RULES,
  MEASURES,
  type Measure,
  type ProviderWellnessDay,
  type Recording,
  type WellnessFetch,
  type WellnessSource,
  type WellnessWindow,
} from '../domain/wellness'
import type { PhoneWellnessStore } from '../app/record-wellness'
import { fetches, measures } from './tables'

const DAY = /^\d{4}-\d{2}-\d{2}$/

interface Row {
  readonly day: string
  readonly measure: Measure
  readonly value: number
  readonly unit: string
  readonly plausible: boolean
}

const rowsOf = (
  { oldest, newest }: WellnessWindow,
  days: readonly ProviderWellnessDay[]
): Row[] =>
  days.flatMap(({ day, measures: values }) =>
    DAY.test(day) && day >= oldest && day <= newest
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
 * Makes what is stored from `source` for the days of `window` what the
 * Provider answered for them: each value added, or replaced once corrected,
 * and each one the Provider no longer has removed. A day outside the window
 * is never touched. A value unchanged keeps its row as it was, so a repeat
 * changes nothing. One statement whatever the number of days.
 *
 * It first holds the Athlete's watermark for the Provider FOR UPDATE, and
 * answers `stale`, writing nothing, when a fetch sent after this one, or at
 * the same time, was stored already, so the caller asks again.
 */
export const recordWellnessFrom = async (
  { tx, athleteId }: AthleteScope,
  source: WellnessSource,
  fetch: WellnessFetch,
  days: readonly ProviderWellnessDay[]
): Promise<Recording> => {
  // At the epoch, so the first fetch always moves it on.
  await tx
    .insert(fetches)
    .values({ athleteId, provider: source.provider, fetchedAt: new Date(0) })
    .onConflictDoNothing()
  const [held] = await tx
    .select({ fetchedAt: fetches.fetchedAt })
    .from(fetches)
    .where(
      and(
        eq(fetches.athleteId, athleteId),
        eq(fetches.provider, source.provider)
      )
    )
    .for('update')
  // A tie is stale too: a Worker's clock moves only on I/O, so two fetches can carry the same time, and the loser fetches again.
  if (held !== undefined && held.fetchedAt >= fetch.at)
    return { outcome: 'stale' }
  await tx
    .update(fetches)
    .set({ fetchedAt: fetch.at })
    .where(
      and(
        eq(fetches.athleteId, athleteId),
        eq(fetches.provider, source.provider)
      )
    )
  const { oldest, newest } = fetch.window
  const rows = JSON.stringify(rowsOf(fetch.window, days))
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
        and stored.day >= ${oldest}::date
        and stored.day <= ${newest}::date
        and not exists (
          select 1 from incoming
          where incoming.day = stored.day and incoming.measure = stored.measure
        )
      returning 1
    )
    select ((select count(*) from upserted) + (select count(*) from removed))::int as changed
  `)
  return { outcome: 'stored', changed: changed.rows[0]?.changed ?? 0 }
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

// Apple Health has no account TrainWise can see; the phone that read it is the Athlete's own.
const PHONE_ACCOUNT = 'phone'

/** Keeps what the phone sent, each value replacing only the one kept from the same Provider, day and measure. */
export const postgresPhoneWellness = ({
  tx,
  athleteId,
}: AthleteScope): PhoneWellnessStore => ({
  keep: async (provider, values) => {
    await tx
      .insert(measures)
      .values(
        values.map(({ day, measure, value, unit, plausible }) => ({
          athleteId,
          provider,
          account: PHONE_ACCOUNT,
          day,
          measure,
          value,
          unit,
          plausible,
        }))
      )
      .onConflictDoUpdate({
        target: [
          measures.athleteId,
          measures.provider,
          measures.day,
          measures.measure,
        ],
        set: {
          value: sql`excluded.value`,
          plausible: sql`excluded.plausible`,
          changedAt: sql`now()`,
        },
        // Sent again unchanged, it keeps its row as it was.
        setWhere: sql`${measures.value} is distinct from excluded.value`,
      })
  },
})
