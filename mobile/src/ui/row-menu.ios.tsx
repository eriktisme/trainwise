import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import type { ReactElement } from 'react'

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
  if (actions.length === 0) return children
  return (
    <Host matchContents={{ vertical: true }}>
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
