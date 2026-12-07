import { emptyProfile, type Athlete } from '../domain/athlete'
import type { AthleteProfiles, UsersAthlete } from './ports'

export interface SignInPorts<Bound> {
  readonly usersAthlete: UsersAthlete
  /** Binds what follows to the Athlete, and opens their Athlete Profiles. */
  readonly bindTo: (
    athlete: Athlete
  ) => Promise<{ readonly bound: Bound; readonly profiles: AthleteProfiles }>
  readonly newAthleteId: () => string
  readonly now: () => Date
}

/*
 * Turns a signed-in User into their Athlete. The first request a User makes
 * adds the Athlete and its empty Athlete Profile, in the same transaction;
 * every later one finds them. Making it on the first request rather than in a
 * separate sign-up call means no request can arrive for a User whose Athlete
 * does not exist yet.
 */
export const signIn = async <Bound>(
  ports: SignInPorts<Bound>
): Promise<Bound> => {
  const { outcome, athlete } = await ports.usersAthlete.findOrAdd({
    id: ports.newAthleteId(),
    createdAt: ports.now(),
  })
  const { bound, profiles } = await ports.bindTo(athlete)
  if (outcome === 'added') await profiles.add(emptyProfile(athlete))
  return bound
}
