import type { ReactNode } from 'react'
import { View } from 'react-native'

import { Stacking } from './stacking'

/**
 * Two buttons of the same size side by side, such as an answer and its
 * opposite, or one under the other at the accessibility text sizes, the
 * first on top.
 */
export function ButtonPair({
  children,
}: {
  readonly children: readonly [ReactNode, ReactNode]
}) {
  return (
    <Stacking>
      {(stacked) => (
        <View className={stacked ? 'gap-2' : 'flex-row gap-3'}>
          <View className={stacked ? undefined : 'flex-1'}>{children[0]}</View>
          <View className={stacked ? undefined : 'flex-1'}>{children[1]}</View>
        </View>
      )}
    </Stacking>
  )
}
