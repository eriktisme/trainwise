import type { Tab } from '@/ui/tab-bar'

/** The Stage of the build plan the app has reached; each later one turns on more tabs. */
export const STAGE = 2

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

/**
 * Whether a tab shows: once its Stage is reached, or, for the Coach, in a
 * development build whose switch on the Try a change screen turned it on, so
 * it can be tried before the Coach's evaluation passes and its Stage turns
 * it on for everyone.
 */
export const isTabOn = (
  tab: Tab,
  { development = false, coachSwitch = false } = {}
): boolean =>
  TAB_STAGES[tab] <= STAGE || (tab === 'coach' && development && coachSwitch)

export const tabOf = (route: string): Tab =>
  TABS.find((tab) => TAB_ROUTES[tab] === route) ?? 'home'

/** The Stage that turns on each piece that is not a tab, such as Readiness on Home. */
export const PIECE_STAGES = {
  readiness: 4,
} as const

export type Piece = keyof typeof PIECE_STAGES

/** Whether a piece shows: once its Stage is reached, or in a development build whose switch turned it on. */
export const isPieceOn = (
  piece: Piece,
  { development = false, devSwitch = false } = {}
): boolean => PIECE_STAGES[piece] <= STAGE || (development && devSwitch)
