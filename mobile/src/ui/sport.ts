export type Sport = 'running' | 'cycling' | 'strength' | 'mobility'

/**
 * What a Sport is called on screen. Running and cycling read as Run and
 * Ride, the shorter words athletes use, as GLOSSARY.md notes; code and the
 * Coach's tools keep running and cycling.
 */
export const sportLabel: Record<Sport, string> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
  mobility: 'Mobility',
}
