/** Why a response that is not OK failed, by its status: only a 5xx is worth sending again. */
export const failureOf = (
  status: number
): 'signed out' | 'rejected' | 'failed' =>
  status === 401
    ? 'signed out'
    : status >= 400 && status < 500
      ? 'rejected'
      : 'failed'
