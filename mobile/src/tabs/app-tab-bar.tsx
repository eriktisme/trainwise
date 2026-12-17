import type { BottomTabBarProps } from 'expo-router/tabs'

import { TAB_ROUTES, tabOf } from '@/tabs/tabs'
import { rememberTitle } from '@/ui/back-history'
import { TabBar, tabLabel } from '@/ui/tab-bar'

/** Draws the tabs the navigator has, which are the ones this Stage turns on. */
export function AppTabBar({
  state,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const current = tabOf(state.routes[state.index]?.name ?? 'index')
  for (const route of state.routes)
    rememberTitle(route.key, tabLabel(tabOf(route.name)))

  return (
    <TabBar
      tabs={state.routes.map((route) => tabOf(route.name))}
      current={current}
      onSelect={(tab) => {
        const route = state.routes.find((r) => r.name === TAB_ROUTES[tab])
        if (route === undefined) return
        const event = emitter.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        })
        if (tab !== current && !event.defaultPrevented) navigateToTab(route.key)
      }}
    />
  )
}
