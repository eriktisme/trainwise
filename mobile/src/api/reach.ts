/** How long a request may be silent before the phone checks that TrainWise can be reached; most answers start well within it, also when the database first has to wake. */
export const QUIET_MS = 3_000
/** How long that check may take, enough for a slow mobile connection to open. */
export const CHECK_MS = 4_000
// A slow answer, such as the Coach thinking, is checked on less and less often.
const QUIET_MOST_MS = 24_000

/** Whether `check` answers in time; an error is no answer. */
export const answersInTime = async (
  check: (signal: AbortSignal) => Promise<unknown>
): Promise<boolean> => {
  const giveUp = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), CHECK_MS)
  })
  try {
    return await Promise.race([
      check(giveUp.signal).then(
        () => true,
        () => false
      ),
      late,
    ])
  } finally {
    clearTimeout(timer)
    giveUp.abort()
  }
}

/**
 * Runs a request for as long as TrainWise can be reached, and rejects within
 * seconds once it cannot. The phone cannot tell a request that never arrived
 * from one that takes long to answer, so after a silence it asks something
 * small: with an answer to that it goes on waiting, without one it stops the
 * request. So no request needs a time limit of its own, and one whose answer
 * is still arriving, which `arrived` says, is never cut off.
 */
export const whileReachable = async <T>(
  work: (request: {
    readonly signal: AbortSignal
    /** Call it with every piece of the answer. */
    readonly arrived: () => void
  }) => Promise<T>,
  check: (signal: AbortSignal) => Promise<unknown>
): Promise<T> => {
  const giveUp = new AbortController()
  const { promise: cutOff, reject } = Promise.withResolvers<never>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let over = false
  let pieces = 0
  const listen = (quietMs: number) => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const before = pieces
      const reachable = await answersInTime(check)
      // A piece that arrived meanwhile has started the next silence already.
      if (over || pieces !== before) return
      if (reachable) {
        listen(Math.min(quietMs * 2, QUIET_MOST_MS))
        return
      }
      giveUp.abort()
      reject(new Error('TrainWise cannot be reached'))
    }, quietMs)
  }
  const arrived = () => {
    pieces += 1
    if (!over) listen(QUIET_MS)
  }
  listen(QUIET_MS)
  try {
    return await Promise.race([
      work({ signal: giveUp.signal, arrived }),
      cutOff,
    ])
  } finally {
    over = true
    clearTimeout(timer)
  }
}
