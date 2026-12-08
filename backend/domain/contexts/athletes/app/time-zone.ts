import { knownTimeZone } from '@/domain/platform/time-zone'

export interface AthletesTimeZone {
  /** Stores the zone; false when it was already the one stored. */
  readonly set: (timeZone: string) => Promise<boolean>
  /** Asks for what follows the Athlete's days, in the same transaction: their Workouts on the watch and their matching. */
  readonly followDays: () => Promise<void>
}

/** What became of a zone the phone sent: a zone no runtime knows is refused, and the last good one stays. */
export type KeptTimeZone = 'changed' | 'unchanged' | 'refused'

export const keepTimeZone = async (
  zones: AthletesTimeZone,
  sent: string
): Promise<KeptTimeZone> => {
  const known = knownTimeZone(sent)
  if (known === undefined) return 'refused'
  if (!(await zones.set(known))) return 'unchanged'
  await zones.followDays()
  return 'changed'
}
