import type { ReactNode } from 'react'
import { View } from 'react-native'

/**
 * A group of related content on the screen's background, such as the last
 * Activity. It is outlined rather than shadowed, because a shadow barely
 * shows in the dark theme.
 */
export function Card({ children }: { readonly children: ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl border border-border p-4">
      {children}
    </View>
  )
}
