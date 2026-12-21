import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

const KEYS: readonly RegExp[] = [
  // Clerk: publishable keys count too, since one names the instance.
  /\b[ps]k_(?:test|live)_[A-Za-z0-9+/=_-]{16,}/,
  // Sentry auth tokens, which upload source maps; a DSN is public by design.
  /\bsntrys_[A-Za-z0-9+/=_-]{32,}/,
  // Neon API keys.
  /\bnapi_[a-z0-9]{40,}/,
  // Cloudflare API tokens are 40 characters and named in the same line.
  /CLOUDFLARE_API_TOKEN\s*[=:]\s*['"]?[A-Za-z0-9_-]{40}/,
  // Anthropic API and admin keys, which the Coach spends money with.
  /\bsk-ant-[a-z]+\d{2}-[A-Za-z0-9_-]{32,}/,
]

const leaksIn = (text: string): boolean => KEYS.some((key) => key.test(text))

// Everything git would commit: tracked files and untracked ones that are not ignored.
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { cwd: ROOT, encoding: 'utf8' }
)
  .split('\0')
  .filter((file) => file !== '')

const leaks = files.filter((file) => {
  try {
    return leaksIn(readFileSync(join(ROOT, file), 'utf8'))
  } catch {
    // A tracked file deleted in the working tree has nothing to leak.
    return false
  }
})

if (leaks.length > 0) {
  process.stderr.write(
    `Keys found in files git would commit:\n${leaks.map((file) => `  ${file}`).join('\n')}\nKeep keys in .dev.vars or .env, which git ignores.\n`
  )
  process.exit(1)
}
