/** How buying or restoring ended, as the store tells it. */
export type Bought =
  | 'bought'
  | 'cancelled'
  | 'offline'
  | 'failed'
  /** Such as a child's purchase a parent must allow first. */
  | 'waiting for approval'
  | 'other account'
  | 'nothing to restore'
  | 'not restored'

// RevenueCat's error codes, from PURCHASES_ERROR_CODE, whose module loads native code no spec has.
const OUTCOMES: Readonly<Record<string, Bought>> = {
  1: 'cancelled',
  7: 'other account',
  10: 'offline',
  13: 'other account',
  20: 'waiting for approval',
  35: 'offline',
  40: 'other account',
}

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : ''

/** What an error from RevenueCat's SDK means for the Athlete. */
export const failureOf = (error: unknown): Bought =>
  OUTCOMES[codeOf(error)] ?? 'failed'

// Apple has taken these, and only RevenueCat did not take the receipt yet, which its SDK sends again by itself.
const TAKEN = new Set(['8', '12', '16'])

/** Whether the Apple Account already has this subscription, so there is nothing to buy but something to restore. */
export const isAlreadyBought = (error: unknown): boolean =>
  codeOf(error) === '6'

/** How a purchase that ended in this error stands; one Apple took is bought, so nobody is told they have not paid. */
export const purchaseFailure = (error: unknown): Bought =>
  TAKEN.has(codeOf(error)) ? 'bought' : failureOf(error)

interface Note {
  readonly title: string
  readonly message: string
}

/** What the paywall says after an attempt that brought no access, or nothing when there is nothing to say; `accepting` a first Season Plan, that it still waits. */
export const noteFor = (
  outcome: Bought | undefined,
  accepting: boolean
): Note | undefined => {
  switch (outcome) {
    case 'failed':
      return {
        title: 'The purchase did not go through',
        message: accepting
          ? 'You have not subscribed, and your plan is still waiting.'
          : 'You have not subscribed.',
      }
    case 'offline':
      return {
        title: 'No signal',
        message: `The App Store could not be reached. Try again once you have signal${accepting ? '; your plan is still waiting' : ''}.`,
      }
    case 'waiting for approval':
      return {
        title: 'Waiting for approval',
        message: `The App Store asked someone to approve this purchase. ${accepting ? 'Once they have, accept your plan again.' : 'TrainWise opens up once they have.'}`,
      }
    case 'other account':
      return {
        title: 'This subscription belongs to another TrainWise account',
        message:
          'Sign in with the account that subscribed to use it. It cannot be moved to this one while it is active.',
      }
    case 'nothing to restore':
      return {
        title: 'No subscription found',
        message: 'This Apple Account has no active TrainWise subscription.',
      }
    case 'not restored':
      return {
        title: 'Your purchases could not be restored',
        message: 'The App Store did not answer. Try again in a moment.',
      }
    default:
      return undefined
  }
}
