import type { CoachCheck, RaisedSpendCap } from '@repo/contracts'

import { formatDate } from '../../../../audit/time'
import { dollars } from '../checks/words'

type MonthSpend = Pick<
  CoachCheck,
  'spentMicros' | 'capMicros' | 'highestCapMicros' | 'resetsOn'
>

const DOLLAR = 1_000_000

/** Each whole dollar their cap can go up to that would let the Coach answer. */
export const raisesOf = ({
  spentMicros,
  capMicros,
  highestCapMicros,
}: MonthSpend): readonly number[] => {
  const past = Math.floor(Math.max(spentMicros, capMicros) / DOLLAR)
  return Array.from(
    { length: Math.max(0, highestCapMicros / DOLLAR - past) },
    (_, at) => (past + at + 1) * DOLLAR
  )
}

/** What the operator confirms: whose money it is, what is gone and what more may go. */
export const lossWords = (
  { spentMicros, capMicros, resetsOn }: MonthSpend,
  toMicros: number
): string =>
  `This is a loss on this Athlete. They have cost ${dollars(spentMicros)} so far this month, and may cost up to ${dollars(toMicros)} instead of ${dollars(capMicros)} until ${formatDate(resetsOn)}.`

/** What became of raising it to `toMicros`. */
export const raisedWords = (
  outcome: RaisedSpendCap['outcome'],
  toMicros: number
): string => {
  const to = dollars(toMicros)
  const words: Readonly<Record<typeof outcome, string>> = {
    raised: `Raised to ${to} for this month. Their app lets them ask again once it has updated.`,
    'raised already': `Their Spend Cap was ${to} already, so nothing changed.`,
    'below their cap': `Their Spend Cap is higher than ${to} by now, so nothing changed.`,
    'month over':
      'That month is over, so nothing was raised. The spend above is of the new one.',
    'out of range': `No Spend Cap can be raised to ${to}, so nothing changed.`,
    synthetic: 'The Spend Cap of a Synthetic Athlete is never raised.',
  }
  return words[outcome]
}
