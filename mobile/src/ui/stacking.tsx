import { Fragment, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'

import { stacks } from './layout'

/**
 * Parts laid side by side, or one under another at the accessibility text
 * sizes, given whether they stack. It is the only way a screen reads that.
 *
 * When the text size crosses into or out of those sizes with the app open,
 * the parts start afresh. React Native keeps each part's flex basis from the
 * layout before, so a part that was stacked would keep its height as its
 * width once it sits in a row: a chevron pushed off the screen, stats one to
 * a line, two fields of unequal width, until the screen opens again. The
 * component holding `Stacking` keeps its state; only what it lays out
 * starts again.
 */
export function Stacking({
  children,
}: {
  readonly children: (stacked: boolean) => ReactNode
}) {
  const stacked = stacks(useWindowDimensions().fontScale)
  return (
    <Fragment key={stacked ? 'stacked' : 'side by side'}>
      {children(stacked)}
    </Fragment>
  )
}
