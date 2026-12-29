'use client'

import type { AthleteChecks, RaisedSpendCap } from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import {
  NativeSelect,
  NativeSelectOption,
} from '@repo/ui/components/native-select'
import { useId, useState, useTransition } from 'react'

import { whyWords } from '../../../../audit/words'
import { dollars, spendWords } from '../checks/words'
import { FAULT, GONE, Result } from '../do-again/result'
import type { Look } from '../tabs/tab'
import { raiseSpendCap } from './actions'
import { lossWords, raisedWords, raisesOf } from './words'

interface Said {
  readonly at: string
  readonly toMicros: number
  readonly did: RaisedSpendCap | null | 'fault'
  /** The checks as they stood when it was asked. */
  readonly before: AthleteChecks
}

const Outcome = ({
  said: { at, toMicros, did, before },
  checks,
}: {
  readonly said: Said
  readonly checks: AthleteChecks
}) => {
  if (did === null) return GONE
  if (did === 'fault') return FAULT
  return (
    <Result
      at={at}
      words={raisedWords(did.outcome, toMicros)}
      check="coach"
      before={before}
      checks={checks}
    />
  )
}

/** Raises the Athlete's Spend Cap for this month, beside what they spent of it. */
export const RaiseSpendCap = ({
  look,
  checks,
  onChecks,
}: {
  readonly look: Look
  readonly checks: AthleteChecks
  readonly onChecks: (checks: AthleteChecks) => void
}) => {
  const id = useId()
  const [asking, setAsking] = useState(false)
  // Nothing chosen at first, so no cap is raised to one the operator never picked.
  const [chosen, setChosen] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  const [raising, start] = useTransition()
  const spend = 'capMicros' in checks.coach ? checks.coach : null
  const raises = spend === null ? [] : raisesOf(spend)
  const toMicros = raises.find((each) => String(each) === chosen)
  const close = () => {
    setAsking(false)
    setChosen('')
  }
  const confirm = () => {
    if (spend === null || toMicros === undefined) return
    close()
    setSaid(null)
    start(async () => {
      const did = await raiseSpendCap(look, {
        capMicros: toMicros,
        resetsOn: spend.resetsOn,
      }).catch(() => 'fault' as const)
      setSaid({ at: new Date().toISOString(), toMicros, did, before: checks })
      if (did !== null && did !== 'fault' && did.outcome !== 'synthetic')
        onChecks(did.checks)
    })
  }
  return (
    <li className="p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-medium">Raise the Spend Cap</h3>
          <p className="mt-1 text-pretty text-muted">
            {spend === null
              ? 'This month’s spend could not be read. Run the checks again first.'
              : spendWords(spend)}
            {spend !== null &&
              raises.length === 0 &&
              ' It cannot go higher this month.'}
          </p>
        </div>
        {raises.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={raising}
            aria-expanded={asking}
            aria-controls={id}
            onClick={() => (asking ? close() : setAsking(true))}
          >
            {raising ? 'Raising' : 'Raise'}
          </Button>
        )}
      </div>
      <div id={id} className="mt-4 empty:hidden">
        {asking && spend !== null && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-cap`} className="font-medium">
                Spend Cap this month
              </label>
              <NativeSelect
                id={`${id}-cap`}
                value={toMicros === undefined ? '' : chosen}
                onChange={(event) => setChosen(event.target.value)}
                className="w-56"
              >
                <NativeSelectOption value="" disabled>
                  Choose a new cap
                </NativeSelectOption>
                {raises.map((each) => (
                  <NativeSelectOption key={each} value={String(each)}>
                    {dollars(each)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {toMicros !== undefined && (
              <p className="text-pretty">{lossWords(spend, toMicros)}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto">Recorded as: {whyWords(look.why)}</p>
              <div className="ml-auto flex gap-2">
                <Button variant="ghost" size="sm" onClick={close}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={toMicros === undefined}
                  onClick={confirm}
                >
                  {toMicros === undefined
                    ? 'Raise now'
                    : `Raise to ${dollars(toMicros)}`}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div role="status" className="mt-3 empty:hidden">
        {said !== null && <Outcome said={said} checks={checks} />}
      </div>
    </li>
  )
}
