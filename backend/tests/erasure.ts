import { Client } from 'pg'

/**
 * How many rows each app table holds for the Athlete, read as the owner: every
 * table with an athlete_id, the Athlete itself, and the outbox's handled
 * records of their messages, found by the IDs `handled` names.
 */
export const rowsOf = async (
  ownerUrl: string,
  athleteId: string,
  handled: readonly string[]
): Promise<Record<string, number>> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    const { rows: tables } = await client.query<{ name: string }>(`
      select table_schema || '.' || table_name as name
      from information_schema.columns
      where column_name = 'athlete_id'
        and table_schema not in ('pg_catalog', 'information_schema')
      order by 1
    `)
    const counts: Record<string, number> = {}
    const count = async (name: string, where: string, value: unknown) => {
      const { rows } = await client.query<{ count: number }>(
        `select count(*)::int as count from ${name} where ${where}`,
        [value]
      )
      counts[name] = rows[0]?.count ?? 0
    }
    for (const { name } of tables)
      // Kept on erasing, by IDs that name no one after, as domain/erasure/erasure.integration.spec.ts says.
      if (name !== 'coaching.lost_sends')
        await count(name, 'athlete_id = $1', athleteId)
    await count('athletes.athletes', 'id = $1', athleteId)
    await count('outbox.handled_messages', 'message_id = any($1)', handled)
    return counts
  } finally {
    await client.end()
  }
}

/** The IDs of the Athlete's messages the jobs Worker has handled. */
export const handledOf = async (
  ownerUrl: string,
  athleteId: string
): Promise<string[]> => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    const { rows } = await client.query<{ id: string }>(
      `select h.message_id as id from outbox.handled_messages h
       join outbox.messages m on m.id = h.message_id where m.athlete_id = $1`,
      [athleteId]
    )
    return rows.map(({ id }) => id)
  } finally {
    await client.end()
  }
}
