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

/*
 * Each Sport's colour from @repo/brand's quiet.css, as a background class. Mobility
 * keeps the muted grey by choice rather than getting a fourth sport colour:
 * its name always sits beside it, so the grey only has to stay out of the
 * way of the three sport colours.
 */
export const SPORT_FILLS: Record<Sport, string> = {
  running: 'bg-run',
  cycling: 'bg-ride',
  strength: 'bg-strength',
  mobility: 'bg-muted',
}
