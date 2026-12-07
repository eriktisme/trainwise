/**
 * The person TrainWise coaches. Each User, the identity a person signs in
 * with, has exactly one, made the first time they sign in.
 */
export interface Athlete {
  /** A UUIDv7. */
  readonly id: string
  readonly createdAt: Date
}

/**
 * What TrainWise knows about an Athlete's abilities, such as their
 * Thresholds and Zones. It holds nothing yet: it exists from the Athlete's
 * first sign-in, so the slices that learn those things only ever fill it in.
 */
export interface AthleteProfile {
  readonly athleteId: string
}

export const emptyProfile = (athlete: Athlete): AthleteProfile => ({
  athleteId: athlete.id,
})
