/** What a command's use case answers: a refusal is an expected outcome, so it is returned, not thrown. */
export type Outcome<Reason extends string> =
  | { readonly outcome: 'accepted' }
  | { readonly outcome: 'refused'; readonly reason: Reason }

export const accepted = { outcome: 'accepted' } as const

export const refused = <Reason extends string>(
  reason: Reason
): Outcome<Reason> => ({ outcome: 'refused', reason })
