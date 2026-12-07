export interface Athlete {
  readonly id: string
  readonly synthetic: boolean
  readonly createdAt: Date
}

// Empty for now; made with the Athlete so later slices only fill it in.
export interface AthleteProfile {
  readonly athleteId: string
}
