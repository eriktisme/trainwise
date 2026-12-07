import { v7 as uuidv7 } from 'uuid'

import type { AthleteScope, UserScope } from '@/domain/db/connection'

import { signIn as signInWith } from './app/sign-in'
import {
  postgresAthleteProfiles,
  postgresUsersAthlete,
} from './adapters/postgres'

export type { Athlete, AthleteProfile } from './domain/athlete'
export { currentAthlete } from './queries/athlete'

/**
 * Turns the signed-in User into their Athlete, making the Athlete on their
 * first request, and scopes the rest of the transaction to that Athlete.
 */
export const signIn = (user: UserScope): Promise<AthleteScope> =>
  signInWith({
    usersAthlete: postgresUsersAthlete(user),
    bindTo: async (athlete) => {
      const bound = await user.forAthlete(athlete.id)
      return { bound, profiles: postgresAthleteProfiles(bound) }
    },
    // Made here, not on the phone: no request from the app makes an Athlete.
    newAthleteId: uuidv7,
    now: () => new Date(),
  })
