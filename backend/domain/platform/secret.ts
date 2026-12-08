/** Compares every byte whatever the first difference, so the time taken never says how much of a guess was right. */
export const equalBytes = (
  a: ArrayLike<number>,
  b: ArrayLike<number>
): boolean => {
  let difference = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1)
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0)
  return difference === 0
}

const digest = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  )

/**
 * Whether a request carries the shared secret, compared in constant time.
 * Both are hashed first, so their lengths never show either. With no secret
 * set, nothing matches.
 */
export const isSharedSecret = async (
  given: string | undefined,
  secret: string
): Promise<boolean> => {
  if (secret === '' || given === undefined) return false
  const [a, b] = await Promise.all([digest(given), digest(secret)])
  return equalBytes(a, b)
}
