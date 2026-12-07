import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { ERASERS } from '.'

let ownerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

// Read from the catalogue, so a table added with an athlete_id fails here before anyone erases an account that keeps its rows.
describe('erasing an account', () => {
  it('has an eraser for every table that holds an athlete_id', async () => {
    const keyed = await asOwner(
      ownerUrl,
      `select table_schema || '.' || table_name as table
       from information_schema.columns
       where column_name = 'athlete_id'
         and table_schema not in ('pg_catalog', 'information_schema')
       order by 1`
    )
    const erased = new Set(ERASERS.flatMap(({ tables }) => tables))

    expect(
      keyed
        .map(({ table }) => String(table))
        .filter((table) => !erased.has(table))
    ).toEqual([])
  })

  it('may delete from every table an eraser names', async () => {
    const named = ERASERS.flatMap(({ tables }) => tables)

    const refused = await asOwner(
      ownerUrl,
      `select t from unnest($1::text[]) t
       where not has_table_privilege('trainwise_erasure', t, 'DELETE')`,
      [named]
    )

    expect(refused).toEqual([])
  })
})
