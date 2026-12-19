import {
  impactAsync,
  ImpactFeedbackStyle,
  notificationAsync,
  selectionAsync,
  NotificationFeedbackType,
} from 'expo-haptics'

/*
 * The only moments the phone taps the Athlete's hand, so each one means
 * something. Choosing, toggling and moving around stay silent, but for a
 * Workout lifted and dragged across days, and iOS's own
 * controls, such as a switch, keep their own. There is no setting: iOS's
 * System Haptics turns them all off.
 */

// A tap that does not come is never worth an error on screen.
const quietly = (tap: Promise<void>) => void tap.catch(() => undefined)

/** The Athlete approved a Season Plan. */
export const planApproved = (): void =>
  quietly(notificationAsync(NotificationFeedbackType.Success))

/** TrainWise refused a change, or a form refused what was entered. */
export const refused = (): void =>
  quietly(notificationAsync(NotificationFeedbackType.Warning))

/** A finished Workout reached the phone while it was open, and today's card turned to Done. */
export const workoutLanded = (): void =>
  quietly(notificationAsync(NotificationFeedbackType.Success))

/** A form saved, as its check mark settles in. */
export const saved = (): void => quietly(impactAsync(ImpactFeedbackStyle.Light))

/** A Workout lifted from its day by a hold, to drag to another. */
export const lifted = (): void =>
  quietly(impactAsync(ImpactFeedbackStyle.Medium))

/** A dragged Workout crossed onto another day. */
export const crossed = (): void => quietly(selectionAsync())
