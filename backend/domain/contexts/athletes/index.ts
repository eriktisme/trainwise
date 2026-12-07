import { v7 as uuidv7 } from 'uuid'

import type { AthleteScope, UserScope } from '@/domain/db/connection'

import { signIn as signInWith } from './app/sign-in'
import {
  postgresAthleteProfiles,
  postgresUsersAthlete,
} from './adapters/postgres'

export type { Athlete, AthleteProfile } from './domain/athlete'
export { currentAthlete } from './queries/athlete'

// Made on the first request, so no request can reach a User without an Athlete.
export const signIn = (user: UserScope): Promise<AthleteScope> =>
  signInWith({
    usersAthlete: postgresUsersAthlete(user),
    bindTo: (athlete) => {
      const bound = user.forAthlete(athlete.id)
      return { bound, profiles: postgresAthleteProfiles(bound) }
    },
    // Made here, not on the phone, since no request from the app makes an Athlete.
    newAthleteId: uuidv7,
    now: () => new Date(),
  })
