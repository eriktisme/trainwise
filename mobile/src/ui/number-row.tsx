import type { ReactNode } from 'react'
import { Text as NativeText, View } from 'react-native'

import { Stacking } from './stacking'

/**
 * A fact that leads with its number in a column of its own, such as "2 days"
 * and the words after it, so a list of them reads down the numbers; one with
 * no number is its words alone. `children` goes underneath, such as a bar
 * for a number that is a share.
 */
export function NumberRow({
  number,
  words,
  testID,
  className,
  children,
}: {
  readonly number: string | undefined
  readonly words: string
  readonly testID?: string
  /** Its rule, such as `border-t border-border`. */
  readonly className?: string
  readonly children?: ReactNode
}) {
  return (
    // At the accessibility text sizes the number goes above its words, so neither is squeezed.
    <Stacking>
      {(stacked) => (
        <View
          testID={testID}
          accessible
          accessibilityLabel={
            number === undefined ? words : `${number} ${words}`
          }
          className={`gap-2 py-2.5 ${className ?? ''}`}
        >
          <View
            className={`gap-x-3 gap-y-0.5 ${stacked ? '' : 'flex-row items-baseline'}`}
          >
            {number === undefined ? null : (
              <NativeText
                className={`font-sans text-xl font-semibold text-foreground tabular-nums ${stacked ? '' : 'w-24'}`}
              >
                {number}
              </NativeText>
            )}
            <NativeText
              className={`font-sans text-md text-foreground ${stacked ? '' : 'flex-1'}`}
            >
              {words}
            </NativeText>
          </View>
          {children}
        </View>
      )}
    </Stacking>
  )
}
