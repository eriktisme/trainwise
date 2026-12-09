import {
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resetTestEnvironments } from '@evandam93/dev-env'

/*
 * dev-env names a lane after the Vitest worker that runs it, per checkout, so
 * a second run in the same checkout would start, empty and stop the lanes the
 * first is using. The run therefore holds the checkout until it ends, and a
 * second waits for it. Another checkout has lanes of its own and never waits.
 */
const LOCK = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.dev-env/backend-integration-run.json'
)
const POLL_MS = 1000

const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

const holderOf = (): number | undefined => {
  try {
    const { pid } = JSON.parse(readFileSync(LOCK, 'utf8')) as { pid: number }
    return isRunning(pid) ? pid : undefined
  } catch {
    return undefined
  }
}

// Written aside and linked into place, so a reader never finds it half written and only one run makes it.
const tryTake = (): boolean => {
  const draft = `${LOCK}.${process.pid}.tmp`
  writeFileSync(draft, JSON.stringify({ pid: process.pid }))
  try {
    linkSync(draft, LOCK)
    return true
  } catch {
    return false
  } finally {
    rmSync(draft, { force: true })
  }
}

const holdCheckout = async (): Promise<void> => {
  mkdirSync(dirname(LOCK), { recursive: true })
  let told = false
  while (!tryTake()) {
    const holder = holderOf()
    // A run that died left it behind.
    if (holder === undefined) {
      rmSync(LOCK, { force: true })
      continue
    }
    if (!told)
      process.stderr.write(
        `Waiting for the integration run in this checkout, pid ${holder}, to end, since it uses the same lanes.\n`
      )
    told = true
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
}

const letGo = () => {
  if (holderOf() === process.pid) rmSync(LOCK, { force: true })
}

/* Files leave their lane running for the next file, so the run removes every lane once it ends. */
export default async function lanes(): Promise<() => Promise<void>> {
  await holdCheckout()
  process.once('exit', letGo)
  return async () => {
    try {
      await resetTestEnvironments({ target: 'backend' })
    } finally {
      letGo()
    }
  }
}
