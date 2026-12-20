/**
 * Every feature flag the app reads, by its key in PostHog, with the plain name a deploy gives it there.
 * A flag on for everyone is removed, with every check that reads it.
 */
export const FLAGS = {
  'progress-bests': 'The Bests section of Progress',
  'progress-getting-fitter': 'The Getting fitter section of Progress',
  'progress-easy-and-hard': 'The Easy and hard section of Progress',
  'progress-what-to-work-on': 'The What to work on section of Progress',
} as const

export type Flag = keyof typeof FLAGS
