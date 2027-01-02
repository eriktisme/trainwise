import { CANNOT_REACH, NO_ANSWER_TITLES } from '@/api/no-answer'
import { gotNoAnswer } from '@/api/status'

/** How buying or restoring ended, as the store tells it. */
export type Bought =
  | 'bought'
  | 'cancelled'
  | 'offline'
  /** TrainWise did not answer, before the store was asked anything. */
  | 'unreachable'
  | 'failed'
  /** Apple may have taken it: nothing proves it did not, and TrainWise has not seen it. */
  | 'unclear'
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

// Not allowed to buy, and not for sale: the only failures Apple gives before it takes a purchase and never after.
const NOT_BOUGHT = new Set(['3', '5'])

/** Whether the Apple Account already has this subscription, so there is nothing to buy but something to restore. */
export const isAlreadyBought = (error: unknown): boolean =>
  codeOf(error) === '6'

/** How a purchase that ended in this error stands, never that nothing was bought unless the error proves it. */
export const purchaseFailure = (error: unknown): Bought => {
  if (NOT_BOUGHT.has(codeOf(error))) return 'failed'
  const outcome = failureOf(error)
  // No connection too, since the receipt is sent after Apple took the purchase.
  return outcome === 'failed' || outcome === 'offline' ? 'unclear' : outcome
}

/** Whether an attempt ended before the store settled anything, so trying again is the way on. */
export const notDone = (outcome: Bought | undefined): boolean =>
  outcome === 'failed' || gotNoAnswer(outcome)

/**
 * What Check again found, from the store's answer and whether TrainWise
 * answered too. Only when both did and neither knows a subscription is
 * buying offered again.
 */
export const checked = (store: Bought, answered: boolean): Bought => {
  if (store === 'nothing to restore') return answered ? store : 'unclear'
  return notDone(store) ? 'unclear' : store
}

/** How opening the App Store again ended: not getting there says nothing about an earlier visit that is still unclear. */
export const openedAgain = (before: Bought | undefined, next: Bought): Bought =>
  before === 'unclear' && notDone(next) ? before : next

/** Whether to offer buying: never while an earlier purchase may have gone through. */
export const mayBuy = (outcome: Bought | undefined): boolean =>
  outcome !== 'unclear' && outcome !== 'bought'

/** What a purchase or a restore says while TrainWise has not confirmed it, on every screen the same. */
export const slowToArrive = (accepting: boolean): string =>
  `It is taking longer than usual to reach TrainWise. ${accepting ? 'Your plan is accepted' : 'Everything opens up'} by itself as soon as it does.`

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
    case 'unclear':
      return {
        title: 'TrainWise has not seen a subscription yet',
        message: `If the App Store said you subscribed, there is no need to do it again${accepting ? ', and your plan is accepted once it arrives' : ''}.`,
      }
    case 'offline':
      return {
        title: 'No connection to the App Store',
        message: `Try again once you have one${accepting ? '; your plan is still waiting' : ''}.`,
      }
    case 'unreachable':
      return {
        title: NO_ANSWER_TITLES.unreachable,
        message: `${CANNOT_REACH} Try again once it can${accepting ? '; your plan is still waiting' : ''}.`,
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
