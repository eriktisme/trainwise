// Copies the mark from packages/brand, since Mintlify serves only files inside docs/. With --check, fails when a copy is out of date.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const from = join(import.meta.dirname, '../packages/brand/src/logo')
const to = join(import.meta.dirname, 'logo')
const FILES = {
  'intervals.svg': 'light.svg',
  'intervals-dark.svg': 'dark.svg',
  'favicon.svg': 'favicon.svg',
}

const read = (path) => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

mkdirSync(to, { recursive: true })
for (const [source, copy] of Object.entries(FILES)) {
  if (!process.argv.includes('--check'))
    copyFileSync(join(from, source), join(to, copy))
  else if (read(join(from, source)) !== read(join(to, copy))) {
    process.stderr.write(
      `docs/logo/${copy} is out of date. Run: pnpm --filter docs brand\n`
    )
    process.exitCode = 1
  }
}
