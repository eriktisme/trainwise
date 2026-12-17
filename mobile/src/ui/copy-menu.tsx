import { setStringAsync } from 'expo-clipboard'
import type { ReactNode } from 'react'
import { Pressable } from 'react-native'

import { RowMenu } from './row-menu'

/**
 * Lets a long press copy a whole message, as Messages does: iOS lifts it
 * with a Copy menu, and VoiceOver offers Copy as an action.
 */
export function CopyMenu({
  text,
  children,
}: {
  readonly text: string
  readonly children: ReactNode
}) {
  const copy = () => void setStringAsync(text)
  return (
    <RowMenu
      title="Message"
      actions={[{ label: 'Copy', symbol: 'doc.on.doc', onPress: copy }]}
    >
      <Pressable
        accessibilityActions={[{ name: 'copy', label: 'Copy' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'copy') copy()
        }}
      >
        {children}
      </Pressable>
    </RowMenu>
  )
}
