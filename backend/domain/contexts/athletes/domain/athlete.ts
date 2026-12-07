export interface Athlete {
  readonly id: string
  readonly synthetic: boolean
  readonly createdAt: Date
}

// Made with the Athlete, empty; its Thresholds and Zones arrive from a Provider.
export interface AthleteProfile {
  readonly athleteId: string
}
