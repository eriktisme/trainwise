import type { ReactNode } from 'react'

import { TicketLink } from '../app/tickets/ticket-link'
import type { SearchAnswer } from './actions'
import { FoundAthlete } from './found-athlete'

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
  asked,
}: {
  readonly answer: SearchAnswer | { readonly outcome: 'failed' }
  readonly asked: FormData
}) => {
  switch (answer.outcome) {
    case 'found':
      return <FoundAthlete athlete={answer.athlete} asked={asked} />
    case 'ticket':
      return (
        <TicketLink
          number={answer.ticketNumber}
          className="-m-2 block rounded-lg p-2 font-medium text-primary outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Open ticket {answer.ticketNumber}
        </TicketLink>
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
