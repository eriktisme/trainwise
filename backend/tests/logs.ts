import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ObjectiveEvent } from '@/domain/platform/log'
import { PATIENCE_MS } from '@/tests/jobs'

/*
 * Where this Vitest worker's lane keeps its Workers' logs, in dev-env's
 * layout: .dev-env/<target>.<mode>/<service>.log, the mode named after
 * Vitest's worker, as startTestEnvironment names the lane.
 */
export const laneLogDirectory = (): string => {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim()
  const lane = Number(process.env.VITEST_POOL_ID ?? '1')
  return join(
    root,
    '.dev-env',
    lane === 1 ? 'backend.test' : `backend.test-${lane}`
  )
}

export type LogLine = Readonly<Record<string, unknown>>

// Lines no objective counts, but the only sign a test has of what a Worker did.
type AwaitedEvent = ObjectiveEvent | 'coach turn used' | 'message delayed'

/** Every line a Worker of this lane has written under the event's name so far. */
export const linesOf = (
  service: 'api' | 'jobs',
  event: AwaitedEvent
): LogLine[] => {
  const file = join(laneLogDirectory(), `${service}.log`)
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as LogLine)
    .filter((line) => line.event === event)
}

/*
 * Waits for a Worker to write at least `count` lines the service level
 * objectives count, by their exact name, so a Worker that stops writing one,
 * or renames it, fails.
 */
export const objectiveLines = async (
  service: 'api' | 'jobs',
  event: AwaitedEvent,
  matches: (line: LogLine) => boolean,
  count = 1
): Promise<LogLine[]> => {
  const deadline = performance.now() + PATIENCE_MS
  for (;;) {
    const found = linesOf(service, event).filter(matches)
    if (found.length >= count) return found
    if (performance.now() > deadline)
      throw new Error(
        `The ${service} Worker wrote ${found.length} of ${count} "${event}".`
      )
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

export const objectiveLine = async (
  service: 'api' | 'jobs',
  event: AwaitedEvent,
  matches: (line: LogLine) => boolean
): Promise<LogLine> =>
  (await objectiveLines(service, event, matches)).at(0) ?? {}
