// Writes the .env files a run on a GitHub runner needs to sign people in, from two values of Clerk's development instance: its publishable key and its secret key.
// The rest the backend needs is public, at the address the publishable key names.
import { createPublicKey } from 'node:crypto'
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const {
  CLERK_PUBLISHABLE_KEY: publishable = '',
  CLERK_SECRET_KEY: secret = '',
} = process.env
const missing = [
  ...(publishable === '' ? ['the variable CLERK_PUBLISHABLE_KEY'] : []),
  ...(secret === '' ? ['the secret CLERK_SECRET_KEY'] : []),
]
const stop = (reason) => {
  process.stdout.write(`::error title=No flow ran::${reason}\n`)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## No flow ran\n\n${reason}\n`
    )
  process.exit(1)
}
if (missing.length > 0)
  stop(
    `Every flow signs in through Clerk's development instance, and the GitHub environment app-flows lacks ${missing.join(' and ')}.`
  )
// Production's keys start pk_live_ and sk_live_, and the flows sign up and delete Users.
if (!publishable.startsWith('pk_test_') || !secret.startsWith('sk_test_'))
  stop(
    "The keys in the GitHub environment app-flows are not a development instance's, which start pk_test_ and sk_test_."
  )

const host = Buffer.from(publishable.slice('pk_test_'.length), 'base64')
  .toString()
  .replace(/\$$/, '')
const issuer = `https://${host}`
const response = await fetch(`${issuer}/.well-known/jwks.json`)
if (!response.ok) stop(`Clerk answered ${response.status} for its public key.`)
const { keys } = await response.json()
const jwtKey = createPublicKey({ key: keys[0], format: 'jwk' })
  .export({ type: 'spki', format: 'pem' })
  .trim()

const root = join(import.meta.dirname, '../..')
writeFileSync(
  join(root, 'backend/.env'),
  `CLERK_ISSUER=${issuer}\nCLERK_JWT_KEY="${jwtKey}"\nCLERK_SECRET_KEY=${secret}\n`,
  { flag: 'wx', mode: 0o600 }
)
writeFileSync(
  join(root, 'mobile/.env'),
  `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=${publishable}\n`,
  { flag: 'wx' }
)
