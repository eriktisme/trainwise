'use client'

import type { AthleteChecks, DidAgain } from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import { useId, useState, useTransition } from 'react'

import { formatTime } from '../../../../audit/time'
import { whyWords } from '../../../../audit/words'
import { Checks } from '../checks/checks'
import type { Look } from '../tabs/tab'
import { doAgain, runChecks } from './actions'
import { ACTIONS, changeOf, outcomeWords, SYNTHETIC } from './words'

const GONE = 'This Athlete no longer exists.'
const FAULT =
  'The console got no answer, so this may or may not have been asked for. The Audit tab says which, and the fault is in the logs.'

interface Said {
  readonly at: string
  readonly did: DidAgain | null | 'fault'
  /** The checks as they stood when it was asked. */
  readonly before: AthleteChecks
}

const Result = ({
  said: { at, did, before },
  action,
  checks,
}: {
  readonly said: Said
  readonly action: (typeof ACTIONS)[number]
  readonly checks: AthleteChecks
}) => {
  if (did === null) return GONE
  if (did === 'fault') return FAULT
  if (did.outcome === 'synthetic') return SYNTHETIC
  const change = changeOf(action.what, before, checks)
  return (
    <>
      <p className="text-pretty">
        <time dateTime={at}>{formatTime(at)} UTC</time>: {outcomeWords(did)}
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

const Action = ({
  action,
  look,
  checks,
  onChecks,
}: {
  readonly action: (typeof ACTIONS)[number]
  readonly look: Look
  readonly checks: AthleteChecks
  readonly onChecks: (checks: AthleteChecks) => void
}) => {
  const id = useId()
  const [asking, setAsking] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)
  const [doing, start] = useTransition()
  const confirm = () => {
    setAsking(false)
    setSaid(null)
    start(async () => {
      const did = await doAgain(look, action.what).catch(() => 'fault' as const)
      setSaid({ at: new Date().toISOString(), did, before: checks })
      if (did !== null && did !== 'fault' && did.outcome !== 'synthetic')
        onChecks(did.checks)
    })
  }
  return (
    <li className="p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-medium">{action.title}</h3>
          <p className="mt-1 text-pretty text-muted">{action.does}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={doing}
          aria-expanded={asking}
          aria-controls={id}
          onClick={() => setAsking(!asking)}
        >
          {doing ? action.doing : action.button}
        </Button>
      </div>
      <div id={id} className="mt-4 empty:hidden">
        {asking && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto">Recorded as: {whyWords(look.why)}</p>
            <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button size="sm" autoFocus onClick={confirm}>
              {action.button} now
            </Button>
          </div>
        )}
      </div>
      <div role="status" className="mt-3 empty:hidden">
        {said !== null && (
          <Result said={said} action={action} checks={checks} />
        )}
      </div>
    </li>
  )
}

/** The checks, and what an operator can have done again about them, which runs them again. */
export const ChecksAndActions = ({
  look,
  opened,
  synthetic,
}: {
  readonly look: Look
  readonly opened: AthleteChecks
  readonly synthetic: boolean
}) => {
  const [checks, setChecks] = useState(opened)
  const [failed, setFailed] = useState<string | null>(null)
  const [running, start] = useTransition()
  const runAgain = () =>
    start(async () => {
      const now = await runChecks(look).catch(() => 'fault' as const)
      setFailed(
        now === null
          ? GONE
          : now === 'fault'
            ? 'The checks could not be run again. The fault is in the logs.'
            : null
      )
      if (now !== null && now !== 'fault') setChecks(now)
    })
  return (
    <>
      <Checks checks={checks} runAgain={runAgain} running={running} />
      <p role="status" className="mt-3 text-sm empty:hidden">
        {failed}
      </p>
      <section aria-labelledby="actions" className="mt-10 max-w-2xl text-sm">
        <h2 id="actions" className="text-base font-semibold">
          Actions
        </h2>
        {synthetic ? (
          <p className="mt-3 text-pretty text-muted">{SYNTHETIC}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {ACTIONS.map((action) => (
              <Action
                key={action.what}
                action={action}
                look={look}
                checks={checks}
                onChecks={setChecks}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
