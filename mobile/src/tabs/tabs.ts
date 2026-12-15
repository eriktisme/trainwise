import type { Tab } from '@/ui/tab-bar'

/** The Stage of the build plan the app has reached; each later one turns on more tabs. */
export const STAGE = 4

/** The Stage that turns each tab on, so Stage 1 shows Home and Analytics. */
export const TAB_STAGES: Readonly<Record<Tab, number>> = {
  home: 1,
  plan: 2,
  coach: 3,
  analytics: 1,
}

/** The route file each tab opens, in `src/app/(app)/(tabs)`. */
export const TAB_ROUTES: Readonly<Record<Tab, string>> = {
  home: 'index',
  plan: 'plan',
  coach: 'coach',
  analytics: 'analytics',
}

export const TABS = Object.keys(TAB_ROUTES) as readonly Tab[]

/** Whether a tab shows, which it does once its Stage is reached. */
export const isTabOn = (tab: Tab): boolean => TAB_STAGES[tab] <= STAGE

export const tabOf = (route: string): Tab =>
  TABS.find((tab) => TAB_ROUTES[tab] === route) ?? 'home'
