import type { NoAnswer } from './status'

/** Said short where there is room for one line. */
export const NO_ANSWER_TITLES: Readonly<Record<NoAnswer, string>> = {
  offline: 'No connection',
  unreachable: "TrainWise can't be reached",
}

/** Never that the network blocks TrainWise: the phone cannot tell that from an outage or a VPN. */
export const CANNOT_REACH =
  "TrainWise can't be reached from this network right now."

/** Only beside what is saved on the phone and sent later, so never about connecting, buying or asking the Coach. */
export const CANNOT_REACH_CHANGES_KEPT = `${CANNOT_REACH} Your changes are kept on this phone and send once it can.`
