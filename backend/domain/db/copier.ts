import {
  and,
  asc,
  eq,
  getColumns,
  type InferSelectModel,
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
    after?: PageEnd
  ) => Promise<{ readonly rows: readonly unknown[]; readonly end?: PageEnd }>
}

/** How one context copies an Athlete's rows into their Data Copy: every table and column but those left out by name. */
export type Copier = readonly CopiedTable[]

// A row with JSON can hold a whole season, so fewer are held in a Worker's memory at once.
const ROWS = 1000
const ROWS_WITH_JSON = 25

const camelCase = (name: string): string =>
  name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase())

/** Copies the rows whose `whose`, their `athlete_id` unless named, is the Athlete, without the columns in `leaveOut`. */
export const copied = <T extends PgTable>(
  table: T,
  {
    whose,
    leaveOut = [],
  }: {
    readonly whose?: PgColumn
    readonly leaveOut?: readonly (keyof InferSelectModel<T> & string)[]
  } = {}
): CopiedTable => {
  const every: Record<string, PgColumn> = getColumns(table as PgTable)
  const owner = whose ?? every['athleteId']
  if (owner === undefined)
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
  const limit = Object.values(columns).some((column) =>
    column.getSQLType().startsWith('json')
  )
    ? ROWS_WITH_JSON
    : ROWS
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
        .select({ row: columns, end })
        .from(table as PgTable)
        .where(
          and(
            eq(owner, athleteId),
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
