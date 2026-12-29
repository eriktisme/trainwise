import type { AuditWhy } from '@repo/contracts'
import { sql } from 'drizzle-orm'

import { currentAthlete, userOfAthlete } from '@/domain/contexts/athletes'
import { connectionStatesOf } from '@/domain/contexts/providers'
import type { ConsoleConnection } from '@/domain/db/connection'
import type { OutgoingEmail } from '@/domain/platform/email'

import { lookAt } from './look'
import { auditLines } from './tables'

/** The site's page whose button opens the app's Connections screen; the same for everyone. */
export const CONNECT_AGAIN_URL = 'https://trainwise.dev/connect-again'

const NAMES = { 'intervals.icu': 'Intervals.icu', hevy: 'Hevy' } as const

type Lost = keyof typeof NAMES

/**
 * Whom to ask to connect again, and what they lost, under an audit line. Asked
 * twice within a minute, the second finds the first one's line and asks no one.
 */
export const askToConnectAgain = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string
): Promise<
  | { readonly userId: string; readonly lost: readonly Lost[] }
  | 'synthetic'
  | 'nothing lost'
  | 'already asked'
  | null
> =>
  lookAt(
    connection,
    { ...why, operator, action: 'emailed_to_connect_again', athleteId },
    async (scope) => {
      if ((await currentAthlete(scope)).synthetic) return 'synthetic'
      const lost = (await connectionStatesOf(scope)).flatMap(
        ({ provider, lostAt }) => (lostAt === null ? [] : [provider])
      )
      if (lost.length === 0) return 'nothing lost'
      // One at a time, so the second of two presses sees the first one's line.
      await scope.tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`connect again ${athleteId}`}, 0))`
      )
      const { rows } = await scope.tx.execute<{ asks: number }>(sql`
        select count(*)::int as asks from ${auditLines}
        where athlete_id = ${athleteId} and action = 'emailed_to_connect_again'
          and at > now() - interval '1 minute'
      `)
      if ((rows[0]?.asks ?? 0) > 1) return 'already asked'
      const userId = await userOfAthlete(scope)
      if (userId === undefined) throw new Error('The Athlete has no User.')
      return { userId, lost }
    }
  )

/** Names what stopped and where to go, and nothing else about them or their account. */
export const connectAgainEmail = (
  to: string,
  lost: readonly Lost[]
): OutgoingEmail => {
  const names = lost.map((provider) => NAMES[provider]).join(' and ')
  return {
    to,
    subject: `Connect ${names} to TrainWise again`,
    text: [
      'Hi,',
      `TrainWise can no longer reach your ${names} account${lost.length > 1 ? 's' : ''}, so nothing is read from there or sent there until you connect again.`,
      `On your phone, open this page and tap Open TrainWise:\n${CONNECT_AGAIN_URL}`,
      `Or open the app yourself: tap Connections in the account menu, then ${names}, then Connect again.`,
      'If you need help, reply to this email.',
      'TrainWise',
    ].join('\n\n'),
    // Nobody wrote it by hand, so an out-of-office reply leaves it alone.
    headers: { 'Auto-Submitted': 'auto-generated' },
  }
}
