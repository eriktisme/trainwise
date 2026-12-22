/** As much of a navigator's state as the screen's name needs: the route each level shows. */
export interface ShownState {
  readonly index?: number
  readonly routes: readonly {
    readonly name: string
    readonly params?: object
    readonly state?: ShownState
  }[]
}

/**
 * The route pattern of the screen showing, such as `/conversation/[id]`,
 * from the names of the routes each navigator shows. A route's name is its
 * file's, so the pattern never carries an ID or a parameter's value.
 */
export const screenOf = (state: ShownState | undefined): string | undefined => {
  const names: string[] = []
  for (let level = state; level !== undefined;) {
    const route = level.routes[level.index ?? level.routes.length - 1]
    if (route === undefined) break
    names.push(...route.name.split('/'))
    level = route.state
  }
  if (names.length === 0) return undefined
  // Groups such as (app) and an index route add nothing to the address.
  const parts = names.filter(
    (name) => !/^\(.*\)$/.test(name) && name !== 'index'
  )
  return `/${parts.join('/')}`
}

/** How the athlete reached a screen: a Progress section from its index or a Win in the bell, or today's Workout or Home from the Today widget. */
export type ScreenFrom = 'progress' | 'bell' | 'widget'

const FROM: readonly ScreenFrom[] = ['progress', 'bell', 'widget']

const isFrom = (word: unknown): word is ScreenFrom =>
  FROM.some((each) => each === word)

/**
 * How the athlete reached the screen showing, `progress`, `bell` or
 * `widget`, as the link that opened it says; never any other word a link
 * carries.
 */
export const fromOf = (
  state: ShownState | undefined
): ScreenFrom | undefined => {
  let route: ShownState['routes'][number] | undefined
  for (let level = state; level !== undefined; level = route?.state)
    route = level.routes[level.index ?? level.routes.length - 1]
  const from =
    route?.params !== undefined && 'from' in route.params
      ? route.params.from
      : undefined
  return isFrom(from) ? from : undefined
}
