/** As much of a navigator's state as the screen's name needs: the route each level shows. */
export interface ShownState {
  readonly index?: number
  readonly routes: readonly {
    readonly name: string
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
