import { createContext, type ReactNode } from 'react'
import { View } from 'react-native'

/** Whether content sits inside a Card, so it can allow for the card's inset. */
export const InCard = createContext(false)

/**
 * A group of related content on the screen's background, such as the last
 * Activity. It is outlined rather than shadowed, because a shadow barely
 * shows in the dark theme.
 */
export function Card({ children }: { readonly children: ReactNode }) {
  return (
    <InCard value>
      <View className="gap-3 rounded-2xl border border-border p-4">
        {children}
      </View>
    </InCard>
  )
}
