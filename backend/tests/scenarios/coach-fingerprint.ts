import {
  coachFingerprint,
  REHEARSED_AT,
  rehearse,
} from '@/tests/coach-eval/run'
import {
  NEW_ATHLETE,
  SITUATIONS,
  type Situation,
} from '@/tests/coach-eval/situations'
import { copiedDatabase, type LocalDatabase } from '@/tests/database'

/*
 * Each Athlete's situations are rehearsed in turn, and Athletes at once, since
 * none reads another's data. So two spec files split the situations by
 * Athlete, and between them every situation, and the steps no situation
 * takes, is rehearsed as the eval rehearses it. Seeding a Synthetic Athlete
 * costs most of a rehearsal, so each file seeds two, keeping both well inside
 * the time budget. A new Athlete falls in the second.
 */
const FIRST: readonly Situation['athlete'][] = ['rising', 'novice', NEW_ATHLETE]

export const situationsOf = (half: 'first' | 'second'): Situation[] =>
  SITUATIONS.filter(
    ({ athlete }) => FIRST.includes(athlete) === (half === 'first')
  )

/** The fingerprints of two rehearsals of the same situations, one after the other, each on empty data, as each run of the eval starts. */
export const twoFingerprints = async (
  database: LocalDatabase,
  situations: readonly Situation[]
): Promise<[string, string]> => {
  const again = await copiedDatabase(database, 'rehearsed_again')
  const first = coachFingerprint(
    await rehearse(database, REHEARSED_AT, situations)
  )
  return [
    first,
    coachFingerprint(await rehearse(again, REHEARSED_AT, situations)),
  ]
}
