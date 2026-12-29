type Status = { readonly status: string }

/**
 * What the account menu's Connections row says beside its title: how many
 * Connections were lost, since each needs the Athlete to connect again,
 * or else how many work, or nothing before any answer.
 */
export const connectionsValue = (
  intervals: Status,
  hevy: Status,
  health: Status
): string | undefined => {
  const lost = [intervals, hevy].filter((p) => p.status === 'lost').length
  if (lost > 0) return `${lost} lost`
  const working = [intervals, hevy].filter(
    (p) => p.status === 'connected'
  ).length
  const count = working + (health.status === 'on' ? 1 : 0)
  return count > 0 ? `${count} connected` : undefined
}

const LABELS: Readonly<Record<string, string>> = {
  checking: 'Checking',
  connected: 'Connected',
  lost: 'Connection lost',
  'not connected': 'Not connected',
}

/** What a Provider's row in Connections says; without `why` the answer may still come. */
export const connectionLabel = (
  state: Status & { readonly why?: string }
): string | undefined =>
  state.status === 'unknown'
    ? state.why === undefined
      ? LABELS['checking']
      : 'Could not check'
    : LABELS[state.status]
