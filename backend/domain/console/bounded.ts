import type { Bounded } from '@repo/contracts'

/** The most rows of each list a tab shows; a query asks for one more, to know whether more exist. */
export const MOST_ROWS = 30

export const bounded = <Row>(
  rows: readonly Row[],
  most = MOST_ROWS
): Bounded<Row> => ({
  rows: rows.slice(0, most),
  more: rows.length > most,
})
