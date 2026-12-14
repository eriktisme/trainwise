/**
 * Keeps one read of an Athlete's for the rest of its transaction, for a read
 * an Update repeats, such as the time zone, which costs a round trip to the
 * database each time.
 * Any write or lock for that Athlete, in any transaction or savepoint, calls
 * `forget`, and the next read goes to the database again: a savepoint is
 * another transaction object, so its writes could not otherwise reach what the
 * outer one kept.
 */
export const rememberedPerTransaction = <T>() => {
  // One count per Athlete this isolate has seen, raised by every change.
  const changes = new Map<string, number>()
  const kept = new WeakMap<
    object,
    Map<string, { readonly change: number; readonly value: T }>
  >()
  return {
    read: async (
      // Any AthleteScope; the transaction is only a key.
      { tx, athleteId }: { readonly tx: object; readonly athleteId: string },
      read: () => Promise<T>
    ): Promise<T> => {
      const change = changes.get(athleteId) ?? 0
      const byAthlete = kept.get(tx) ?? new Map()
      kept.set(tx, byAthlete)
      const known = byAthlete.get(athleteId)
      if (known !== undefined && known.change === change) return known.value
      const value = await read()
      byAthlete.set(athleteId, { change, value })
      return value
    },
    forget: (athleteId: string): void => {
      changes.set(athleteId, (changes.get(athleteId) ?? 0) + 1)
    },
  }
}
