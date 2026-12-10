import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/** The scores a person accepted from a real run, and the Coach they scored. */
export interface Accepted {
  readonly fingerprint: string
  readonly acceptedOn: string
  readonly scores: Readonly<Record<string, number>>
}

export const ACCEPTED_FILE = new URL('./accepted.json', import.meta.url)

/** The accepted scores, or null before any real run was accepted. */
export const readAccepted = (): Accepted | null =>
  existsSync(ACCEPTED_FILE)
    ? (JSON.parse(readFileSync(ACCEPTED_FILE, 'utf8')) as Accepted)
    : null

export const writeAccepted = (accepted: Accepted): void =>
  writeFileSync(ACCEPTED_FILE, `${JSON.stringify(accepted, null, 2)}\n`)

/** The situations below their accepted score, or below full marks when none was accepted. */
export const fallenBelow = (
  scores: Readonly<Record<string, number>>,
  accepted: Accepted | null
): string[] =>
  Object.entries(scores).flatMap(([key, score]) => {
    const bar = accepted?.scores[key] ?? 1
    return score < bar ? [key] : []
  })
