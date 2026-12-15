import { cloneElement, type ReactElement } from 'react'

import { type RowAction, showRowActions } from './row-actions'

/** Offers a row's actions on a long press, as a dialog where the system has no context menu for React Native's views. */
export function RowMenu({
  title,
  actions,
  children,
}: {
  readonly title: string
  readonly actions: readonly RowAction[]
  readonly children: ReactElement<{ onLongPress?: () => void }>
}) {
  if (actions.length === 0) return children
  return cloneElement(children, {
    onLongPress: () => showRowActions(title, actions),
  })
}
