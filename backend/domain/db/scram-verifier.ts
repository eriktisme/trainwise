import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'

const ITERATIONS = 4096

const hmac = (key: Buffer, text: string): Buffer =>
  createHmac('sha256', key).update(text).digest()

/**
 * What Postgres stores for a password under SCRAM-SHA-256, so the password
 * itself never has to be sent: `ALTER ROLE ... PASSWORD` accepts this as is.
 */
export const scramVerifier = (
  password: string,
  salt: Buffer = randomBytes(16)
): string => {
  // Postgres normalises other passwords with SASLprep first, which this skips.
  if (!/^[\x21-\x7e]+$/.test(password))
    throw new Error('Only printable ASCII passwords are supported.')
  const salted = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256')
  const storedKey = createHash('sha256')
    .update(hmac(salted, 'Client Key'))
    .digest()
  const serverKey = hmac(salted, 'Server Key')
  return `SCRAM-SHA-256$${ITERATIONS}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
}
