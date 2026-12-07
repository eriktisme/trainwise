/** Why a response that is not OK failed, by its status: only a 5xx, or a 429 later on, is worth sending again. */
export const failureOf = (
  status: number
): 'signed out' | 'rate limited' | 'rejected' | 'failed' =>
  status === 401
    ? 'signed out'
    : status === 429
      ? 'rate limited'
      : status >= 400 && status < 500
        ? 'rejected'
        : 'failed'
