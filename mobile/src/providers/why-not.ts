import type { ApiResult } from '@/api/client'
import {
  CANNOT_REACH,
  CANNOT_REACH_CHANGES_KEPT,
  NO_ANSWER_TITLES,
} from '@/api/no-answer'
import { gotNoAnswer, type NoAnswer } from '@/api/status'

import type { NotConnected } from './approval'
import type { NotChecked } from './connection-check'

type Provider = 'Hevy' | 'Intervals.icu'

type Failure = Extract<ApiResult<never>, { ok: false }>

interface Words {
  readonly title: string
  readonly message: string
}

/** Why an action on a Connection did not work. */
export type NotDone =
  | NotConnected
  /** Nothing was sent to the Provider. */
  | NoAnswer
  /** TrainWise was asked to do it and never said whether it did. */
  | 'unsure'
  | 'trainwise failed'

/** Why TrainWise did not start connecting, which asks nothing of the Provider yet. */
export const notStarted = ({ reason }: Failure): NotDone =>
  gotNoAnswer(reason) ? reason : 'trainwise failed'

/** Why TrainWise did not finish: its 502 and 409 say the Provider did not answer or did not accept the code. */
export const notFinished = ({ reason, status }: Failure): NotDone => {
  if (gotNoAnswer(reason)) return 'unsure'
  return status === 502 || status === 409 ? 'failed' : 'trainwise failed'
}

/** What is said for the reasons that are the same for every Provider. */
export const whyNotDone = (
  outcome: Exclude<NotDone, 'cancelled' | 'declined'>,
  provider: Provider
): Words => {
  switch (outcome) {
    case 'offline':
      return {
        title: NO_ANSWER_TITLES.offline,
        message: `Connecting ${provider} needs one. Nothing was shared, so try again once you have it.`,
      }
    case 'unreachable':
      return {
        title: `${provider} is not connected yet`,
        message: `${CANNOT_REACH} Nothing was shared, so try again once it can.`,
      }
    case 'unsure':
      return {
        title: 'TrainWise did not answer',
        message: `This may or may not have worked. The screen shows whether ${provider} is connected once TrainWise can be reached.`,
      }
    case 'trainwise failed':
      return {
        title: 'Something went wrong at TrainWise',
        message: `This is not down to ${provider}. Try again in a minute.`,
      }
    default:
      return {
        title: `${provider} did not answer`,
        message:
          'Nothing changed. This is usually brief, so try again in a minute.',
      }
  }
}

/** What is said when TrainWise could not say whether `what` is connected. */
export const whyNotChecked = (why: NotChecked, what: string): Words => {
  switch (why) {
    case 'offline':
      return {
        title: NO_ANSWER_TITLES.offline,
        message: `TrainWise needs one to see whether ${what} connected. Your changes are kept on this phone and send once you have one.`,
      }
    case 'unreachable':
      return { title: 'Could not check', message: CANNOT_REACH_CHANGES_KEPT }
    default:
      return {
        title: 'Could not check',
        message: `Something went wrong at TrainWise, so it could not see whether ${what} connected. Nothing has changed.`,
      }
  }
}
