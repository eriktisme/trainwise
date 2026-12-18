import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import type { ReactElement } from 'react'
import { useWindowDimensions } from 'react-native'

import type { RowAction } from './row-actions'

/**
 * Opens a row's actions on a long press as iOS's own context menu, lifted
 * from the row with each action's symbol, as Mail and Messages do.
 */
export function RowMenu({
  actions,
  children,
}: {
  readonly title: string
  readonly actions: readonly RowAction[]
  readonly children: ReactElement
}) {
  const { fontScale } = useWindowDimensions()
  if (actions.length === 0) return children
  return (
    // Measured once, so a new text size with the app open starts it afresh, or the row keeps its old height and cuts its words off.
    // Without the safe area, or a row measured under the status bar comes out shorter by it and the next row draws over its end.
    <Host
      key={fontScale}
      ignoreSafeArea="all"
      matchContents={{ vertical: true }}
    >
      <ContextMenu>
        <ContextMenu.Items>
          {actions.map(({ label, symbol, destructive, onPress }) => (
            <Button
              key={label}
              label={label}
              systemImage={symbol}
              role={destructive === true ? 'destructive' : 'default'}
              onPress={onPress}
            />
          ))}
        </ContextMenu.Items>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }} boundedByHost>
            {children}
          </RNHostView>
        </ContextMenu.Trigger>
      </ContextMenu>
    </Host>
  )
}
