import type { SeasonPlanVersion } from '@/domain/contexts/planning'

/** For a spec whose Athlete never declines a Draft. */
export const NO_DECLINES = {
  decline: async () => {},
  declinedAt: async () => null,
  standingDecline: async () => null,
}

/**
 * Declines kept in memory beside a spec's own Versions, in the order they
 * were drafted; `byProposal` names the Versions a Proposal's approval made,
 * which never end a decline.
 */
export const declinesInMemory = (
  versions: readonly SeasonPlanVersion[],
  byProposal: ReadonlySet<string> = new Set()
) => {
  const declined = new Map<string, Date>()
  return {
    decline: async (id: string) => {
      if (!declined.has(id)) declined.set(id, new Date())
    },
    declinedAt: async (id: string) => declined.get(id) ?? null,
    standingDecline: async () => {
      const at = versions.findLastIndex(({ id }) => declined.has(id))
      const version = versions[at]
      if (version === undefined) return null
      const later = versions.slice(at + 1)
      return later.some(({ id }) => !byProposal.has(id))
        ? null
        : { ...version, declinedAt: declined.get(version.id) ?? new Date() }
    },
  }
}
