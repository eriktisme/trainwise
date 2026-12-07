export interface Athlete {
  readonly id: string
  /**
   * A Synthetic Athlete, made up for testing and demos. Fixed when the
   * Athlete is made, and left out of anything that looks across athletes.
   */
  readonly synthetic: boolean
  readonly createdAt: Date
}

// Empty for now; made with the Athlete so later slices only fill it in.
export interface AthleteProfile {
  readonly athleteId: string
}
