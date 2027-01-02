import { type NotDone, whyNotDone } from './why-not'

/** Exactly what TrainWise does in Hevy, said once wherever it is connected. */
export const HEVY_ACCESS =
  'TrainWise puts your next two strength sessions in a TrainWise folder of routines, keeps them up to date, and reads back the workouts you finish.'

/** Why Hevy is not connected after trying, said where the Athlete tried. */
export const hevyWhyNot = (
  outcome: NotDone
): { readonly title: string; readonly message: string } => {
  switch (outcome) {
    case 'cancelled':
      return {
        title: 'You closed Hevy before allowing',
        message: 'Nothing was shared. Try again whenever you are ready.',
      }
    case 'declined':
      return {
        title: 'Access was not allowed',
        message:
          'Nothing was shared. Your strength sessions stay in TrainWise until you connect.',
      }
    default:
      return whyNotDone(outcome, 'Hevy')
  }
}
