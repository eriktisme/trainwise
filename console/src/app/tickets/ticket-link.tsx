'use client'

import type { ReactNode } from 'react'

import { useOpenedByPress } from '../opened'
import { usePress } from '../press'
import { openTicket } from './[number]/actions'

/** Leads to a Ticket. Pressing it opens the Ticket at once, under its own audit line. */
export const TicketLink = ({
  number,
  className,
  children,
}: {
  readonly number: number
  readonly className: string
  readonly children: ReactNode
}) => {
  const { show } = useOpenedByPress()
  const { opening, failed, link } = usePress(async (stillHere) => {
    const opened = await openTicket(number).catch(() => null)
    if (opened?.status === 'opened') {
      if (stillHere()) show({ ...opened, at: performance.now() })
      return null
    }
    return opened?.status === 'not found'
      ? 'This ticket no longer exists.'
      : 'The ticket could not be opened. Try again; the fault is in the logs.'
  })
  return (
    <>
      <a {...link} href={`/tickets/${number}`} className={className}>
        {opening ? `Opening ticket ${number}` : children}
      </a>
      {failed !== null && (
        <p role="status" className="mt-1 text-pretty">
          {failed}
        </p>
      )}
    </>
  )
}
