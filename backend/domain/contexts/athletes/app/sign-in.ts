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

export const signIn = async <Bound>(
  ports: SignInPorts<Bound>
): Promise<Bound> => {
  const { outcome, athlete } = await ports.usersAthlete.findOrAdd({
    id: ports.newAthleteId(),
    synthetic: false,
    createdAt: ports.now(),
  })
  const { bound, profiles } = ports.bindTo(athlete)
  if (outcome === 'added') await profiles.addEmpty()
  return bound
}
