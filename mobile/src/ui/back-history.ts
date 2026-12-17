/*
 * The titles of the screens open, by their route, so a long press on Back
 * can list the earlier ones as iOS's own back button does. Kept in memory,
 * written as each screen draws, since a route's title is known only there.
 */
const titles = new Map<string, string>()

/** Notes the title a route shows, as its screen draws it. */
export const rememberTitle = (routeKey: string, title: string): void => {
  titles.set(routeKey, title)
}

interface RouteLike {
  readonly key?: string
  readonly state?: unknown
}

interface NestedState {
  readonly index?: number
  readonly routes: readonly RouteLike[]
}

const isNested = (state: unknown): state is NestedState =>
  typeof state === 'object' && state !== null && 'routes' in state

// A route holding a navigator, such as the tabs, is named by the screen it shows.
const titleOf = (route: RouteLike): string | undefined => {
  const own = route.key === undefined ? undefined : titles.get(route.key)
  if (own !== undefined || !isNested(route.state)) return own
  const nested = route.state.routes[route.state.index ?? 0]
  return nested === undefined ? undefined : titleOf(nested)
}

export interface EarlierScreen {
  readonly title: string
  /** How many screens to go back to reach it. */
  readonly steps: number
}

/** The screens below the current one, nearest first, as iOS lists them; a title shown twice goes to the nearer one. */
export const earlierScreens = (
  routes: readonly RouteLike[],
  index: number
): EarlierScreen[] =>
  Array.from({ length: index }, (_, steps) => steps + 1)
    .flatMap((steps) => {
      const route = routes[index - steps]
      const title = route === undefined ? undefined : titleOf(route)
      return title === undefined ? [] : [{ title, steps }]
    })
    .filter(
      (screen, at, all) =>
        all.findIndex((each) => each.title === screen.title) === at
    )
