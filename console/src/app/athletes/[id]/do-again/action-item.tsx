'use client'

import type { AuditWhy } from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import { type ReactNode, useId, useState } from 'react'

import { whyWords } from '../../../../audit/words'

/** One action in the list: what it does, a button that asks to confirm, and what became of it. */
export const ActionItem = ({
  title,
  does,
  button,
  doing,
  why,
  onConfirm,
  result,
}: {
  readonly title: string
  readonly does: string
  readonly button: string
  /** What the button says while it runs, or null while it does not. */
  readonly doing: string | null
  readonly why: AuditWhy
  readonly onConfirm: () => void
  readonly result: ReactNode
}) => {
  const id = useId()
  const [asking, setAsking] = useState(false)
  return (
    <li className="p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-medium">{title}</h3>
          <p className="mt-1 text-pretty text-muted">{does}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={doing !== null}
          aria-expanded={asking}
          aria-controls={id}
          onClick={() => setAsking(!asking)}
        >
          {doing ?? button}
        </Button>
      </div>
      <div id={id} className="mt-4 empty:hidden">
        {asking && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto">Recorded as: {whyWords(why)}</p>
            <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setAsking(false)
                onConfirm()
              }}
            >
              {button} now
            </Button>
          </div>
        )}
      </div>
      <div role="status" className="mt-3 empty:hidden">
        {result}
      </div>
    </li>
  )
}
