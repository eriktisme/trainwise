/** An Athlete as the support console shows them, never with anything from their health data. */
export interface ConsoleAthlete {
  readonly id: string
  /** The instant their Athlete was made, as ISO 8601. */
  readonly signedUpAt: string
  readonly synthetic: boolean
}

/** What the console's Worker may ask the backend over its service binding; `operator` is the email Access verified, never one the browser sent. */
export interface ConsoleBackend {
  athlete(operator: string, athleteId: string): Promise<ConsoleAthlete | null>
}
