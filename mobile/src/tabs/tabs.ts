import type { Tab } from '@/ui/tab-bar'

/** The route file each tab opens, in `src/app/(app)/(tabs)`. */
export const TAB_ROUTES: Readonly<Record<Tab, string>> = {
  home: 'index',
  plan: 'plan',
  coach: 'coach',
  analytics: 'analytics',
}

export const TABS = Object.keys(TAB_ROUTES) as readonly Tab[]

export const tabOf = (route: string): Tab =>
  TABS.find((tab) => TAB_ROUTES[tab] === route) ?? 'home'
