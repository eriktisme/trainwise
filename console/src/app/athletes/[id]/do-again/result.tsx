'use client'

import type { AthleteChecks } from '@repo/contracts'

import { formatTime } from '../../../../audit/time'
import { changeOf } from './words'

export const GONE = 'This Athlete no longer exists.'
export const FAULT =
  'The console got no answer, so this may or may not have been asked for. The Audit tab says which, and the fault is in the logs.'

/** What became of an action, with what its check says now against before. */
export const Result = ({
  at,
  words,
  check,
  before,
  checks,
}: {
  readonly at: string
  readonly words: string
  readonly check: keyof AthleteChecks
  /** The checks as they stood when it was asked. */
  readonly before: AthleteChecks
  readonly checks: AthleteChecks
}) => {
  const change = changeOf(check, before, checks)
  return (
    <>
      <p className="text-pretty">
        <time dateTime={at}>{formatTime(at)} UTC</time>: {words}
      </p>
      {change !== null && (
        <>
          <p className="mt-1 font-medium">{change.check}</p>
          {change.fresh.length > 0 && (
            <ul className="mt-1 flex flex-col gap-1 text-muted">
              {change.fresh.map((line) => (
                <li key={line} className="text-pretty">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}
