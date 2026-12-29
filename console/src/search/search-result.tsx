import { Badge } from '@repo/ui/components/badge'
import type { ReactNode } from 'react'

import { formatDay } from '../audit/time'
import type { SearchAnswer } from './actions'

const Nothing = ({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) => (
  <>
    <p className="font-medium">{title}</p>
    <p className="mt-1 text-pretty text-muted">{children}</p>
  </>
)

/** What a search answered; `failed` is a fault, which like an unreachable Clerk never reads as there being no Athlete. */
export const SearchResult = ({
  answer,
}: {
  readonly answer: SearchAnswer | { readonly outcome: 'failed' }
}) => {
  switch (answer.outcome) {
    case 'found':
      return (
        <a
          href={`/athletes/${answer.athlete.id}`}
          className="-m-2 block rounded-lg p-2 outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex items-center gap-2">
            <span className="font-medium text-primary">Open the Athlete</span>
            {answer.athlete.synthetic && (
              <Badge variant="secondary">Synthetic</Badge>
            )}
          </span>
          <span className="mt-1 block text-muted">
            Signed up {formatDay(answer.athlete.signedUpAt)}
          </span>
          <span className="mt-1 block font-mono text-xs text-muted">
            {answer.athlete.id}
          </span>
        </a>
      )
    case 'ticket':
      return (
        <a
          href={`/tickets/${answer.ticketNumber}`}
          className="-m-2 block rounded-lg p-2 font-medium text-primary outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Open ticket {answer.ticketNumber}
        </a>
      )
    case 'not found':
      return (
        <Nothing title="No Athlete or ticket found">
          They may have signed up with a second email, or never confirmed this
          one. Ask which email they sign in with.
        </Nothing>
      )
    case 'unavailable':
      return (
        <Nothing title="Clerk could not be reached">
          This email was not looked up. Try again, or search by Athlete id.
        </Nothing>
      )
    case 'not a query':
      return (
        <Nothing title="That is not a whole email, id or ticket">
          Type the whole email, Athlete id or ticket number. A name or part of
          one finds no one.
        </Nothing>
      )
    case 'no reason':
      return <Nothing title="Choose a reason first">Nothing was read.</Nothing>
  }
  return (
    <Nothing title="The search did not finish">
      This does not mean there is no Athlete. Try again; the fault is in the
      logs.
    </Nothing>
  )
}
