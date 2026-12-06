import { exportSPKI, generateKeyPair, SignJWT } from 'jose'

/*
 * A stand-in for a Clerk instance: a key pair made for one test run, which
 * signs session tokens shaped like Clerk's. The API is handed only the public
 * key, as it is Clerk's deployed, so a test reaches the same verification a
 * real phone does.
 */
export const localClerk = async (
  issuer = 'https://local-only.clerk.accounts.dev'
) => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwtKey = await exportSPKI(publicKey)

  const sessionToken = (
    userId: string,
    options: { readonly expiresIn?: number; readonly issuer?: string } = {}
  ): Promise<string> => {
    const now = Math.floor(Date.now() / 1000)
    return (
      new SignJWT({ sid: `sess_${userId}` })
        // Clerk marks a session token by its category, and refuses one without it.
        .setProtectedHeader({
          alg: 'RS256',
          typ: 'JWT',
          cat: 'cl_B7d4PD111AAA',
        })
        .setSubject(userId)
        .setIssuer(options.issuer ?? issuer)
        .setIssuedAt(now - 5)
        .setNotBefore(now - 5)
        .setExpirationTime(now + (options.expiresIn ?? 60))
        .sign(privateKey)
    )
  }

  return { issuer, jwtKey, sessionToken }
}
