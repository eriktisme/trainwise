import type { NotConnected } from './approval'

/** Exactly what TrainWise does in Hevy, said once wherever it is connected. */
export const HEVY_ACCESS =
  'TrainWise puts your next two strength sessions in a TrainWise folder of routines, keeps them up to date, and reads back the workouts you finish.'

/** Why Hevy is not connected after trying, said where the Athlete tried. */
export const HEVY_WHY_NOT: Record<
  NotConnected,
  { readonly title: string; readonly message: string }
> = {
  cancelled: {
    title: 'You closed Hevy before allowing',
    message: 'Nothing was shared. Try again whenever you are ready.',
  },
  declined: {
    title: 'Access was not allowed',
    message:
      'Nothing was shared. Your strength sessions stay in TrainWise until you connect.',
  },
  failed: {
    title: 'Hevy did not answer',
    message:
      'Nothing changed. This is usually brief, so try again in a minute.',
  },
}
