import {
  and,
  asc,
  eq,
  getColumns,
  type InferSelectModel,
  type SQL,
  sql,
} from 'drizzle-orm'
import {
  getTableConfig,
  type PgColumn,
  type PgTable,
} from 'drizzle-orm/pg-core'

import type { AthleteScope } from './connection'
import { tableName } from './eraser'

/** Where a page ended: its last row's primary key, as Postgres writes each value. */
export type PageEnd = readonly string[]

export interface CopiedTable {
  /** `schema.table`, which the coverage spec checks. */
  readonly name: string
  /** What the Data Copy calls it, such as `goalEvents`. */
  readonly title: string
  readonly columns: readonly string[]
  readonly leftOut: readonly string[]
  /** The rows after a page's end, and where this page ends; no end once there are no more. */
  readonly page: (
    athlete: AthleteScope,
    after: PageEnd | undefined,
    /** The addresses the User has proved theirs, in lower case. */
    verified: readonly string[]
  ) => Promise<{ readonly rows: readonly unknown[]; readonly end?: PageEnd }>
}

/** How one context copies an Athlete's rows into their Data Copy: every table and column but those left out by name. */
export type Copier = readonly CopiedTable[]

// A row with JSON can hold a whole season, so fewer are held in a Worker's memory at once.
const ROWS = 1000
const ROWS_WITH_JSON = 25

const camelCase = (name: string): string =>
  name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase())

/** Copies the rows whose `athlete_id` is the Athlete, or those `whose` finds, without the columns in `leaveOut`. */
export const copied = <T extends PgTable>(
  table: T,
  {
    whose,
    leaveOut = [],
    atOnce,
    also = {},
  }: {
    readonly whose?: (athleteId: string) => SQL | undefined
    readonly leaveOut?: readonly (keyof InferSelectModel<T> & string)[]
    /** How many rows a page holds, for a table whose rows are long. */
    readonly atOnce?: number
    /** What the copy says beside each row that the table itself does not. */
    readonly also?: Readonly<Record<string, SQL>>
  } = {}
): CopiedTable => {
  const every: Record<string, PgColumn> = getColumns<PgTable>(table)
  const owner = every['athleteId']
  const theirs =
    whose ?? (owner && ((athleteId: string) => eq(owner, athleteId)))
  if (theirs === undefined)
    throw new Error(`${tableName(table)} does not say whose its rows are.`)
  const { name, primaryKeys } = getTableConfig(table)
  const key =
    primaryKeys[0]?.columns ??
    Object.values(every).filter((column) => column.primary)
  const columns = Object.fromEntries(
    Object.entries(every).filter(
      ([field]) =>
        field !== 'athleteId' && !leaveOut.some((left) => left === field)
    )
  )
  const limit =
    atOnce ??
    (Object.values(columns).some((column) =>
      column.getSQLType().startsWith('json')
    )
      ? ROWS_WITH_JSON
      : ROWS)
  // As text, since a JavaScript Date would cut a time's microseconds and read the same rows again.
  const end = sql<string[]>`json_build_array(${sql.join(
    key.map((column) => sql`${column}::text`),
    sql`, `
  )})`

  return {
    name: tableName(table),
    title: camelCase(name),
    columns: Object.keys(columns),
    leftOut: leaveOut,
    page: async ({ tx, athleteId }, after) => {
      const read = await tx
        .select({ row: { ...columns, ...also }, end })
        .from(table)
        .where(
          and(
            theirs(athleteId),
            after === undefined
              ? undefined
              : sql`(${sql.join(key, sql`, `)}) > (${sql.join(
                  after.map((value) => sql`${value}`),
                  sql`, `
                )})`
          )
        )
        .orderBy(...key.map((column) => asc(column)))
        .limit(limit)
      return {
        rows: read.map(({ row }) => row),
        ...(read.length < limit ? {} : { end: read.at(-1)?.end }),
      }
    },
  }
}

/**
 * A table only trainwise_copy may read for the Athlete. The role is taken for
 * this one read and given back, with the addresses the policies on support
 * email ask for.
 */
export const asCopyRole = (table: CopiedTable): CopiedTable => ({
  ...table,
  page: async (athlete, after, verified) => {
    await athlete.tx.execute(
      sql`select set_config('app.copying_addresses', ${verified.join('\n')}, true)`
    )
    await athlete.tx.execute(sql`set local role trainwise_copy`)
    const page = await table.page(athlete, after, verified)
    await athlete.tx.execute(sql`set local role none`)
    return page
  },
})
