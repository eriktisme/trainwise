import type { Athlete } from '../domain/athlete'
import type { AthleteProfiles, UsersAthlete } from './ports'

export interface SignInPorts<Bound> {
  readonly usersAthlete: UsersAthlete
  readonly bindTo: (athlete: Athlete) => {
    readonly bound: Bound
    readonly profiles: AthleteProfiles
  }
  readonly newAthleteId: () => string
  readonly now: () => Date
}

/** Thrown for a User whose account was just erased: their session may still be valid, but they get no new Athlete. */
export class AccountErased extends Error {
  constructor() {
    super('The User was erased.')
    this.name = 'AccountErased'
  }
}

export const signIn = async <Bound>(
  ports: SignInPorts<Bound>
): Promise<{ readonly bound: Bound; readonly athlete: Athlete }> => {
  if (await ports.usersAthlete.wasErased()) throw new AccountErased()
  const { outcome, athlete } = await ports.usersAthlete.findOrAdd({
    id: ports.newAthleteId(),
    synthetic: false,
    createdAt: ports.now(),
  })
  const { bound, profiles } = ports.bindTo(athlete)
  if (outcome === 'added') await profiles.addEmpty()
  return { bound, athlete }
}
