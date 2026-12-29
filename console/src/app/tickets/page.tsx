import { TicketFilter, type TicketState } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'

import { formatTime } from '../../audit/time'
import { backend } from '../../backend'
import { operator } from '../../operator'
import { TopBar } from '../top-bar'
import { TicketLink } from './ticket-link'

const STATES: Readonly<
  Record<TicketState, { readonly label: string; readonly none: string }>
> = {
  open: { label: 'Open', none: 'No ticket is open.' },
  waiting: {
    label: 'Waiting on the athlete',
    none: 'No ticket is waiting on an athlete.',
  },
  closed: { label: 'Closed', none: 'No ticket is closed.' },
}

const hrefOf = (state: string, page = 1): string =>
  `/tickets?${new URLSearchParams({ state, ...(page > 1 ? { page: String(page) } : {}) })}`

const Page = async ({
  searchParams,
}: {
  readonly searchParams: Promise<
    Readonly<Record<string, string | string[] | undefined>>
  >
}) => {
  const search = await searchParams
  const { state, page } = TicketFilter.catch({ state: 'open', page: 1 }).parse({
    state: search.state ?? 'open',
    page: Number(search.page ?? 1),
  })
  const { tickets, more } = await backend().tickets(await operator(), {
    state,
    page,
  })
  return (
    <>
      <TopBar current="/tickets" />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-xl font-semibold">Tickets</h1>
        <nav
          className="mt-6 flex flex-wrap gap-1"
          aria-label="Tickets by state"
        >
          {Object.entries(STATES).map(([each, { label }]) => (
            <Button
              key={each}
              asChild
              size="sm"
              variant={each === state ? 'secondary' : 'ghost'}
              className={each === state ? undefined : 'text-muted'}
            >
              <a
                href={hrefOf(each)}
                aria-current={each === state ? 'page' : undefined}
              >
                {label}
              </a>
            </Button>
          ))}
        </nav>
        <div className="mt-6">
          {tickets.length === 0 ? (
            <p className="text-sm text-muted">
              {page > 1 ? 'There are no older tickets.' : STATES[state].none}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Last email (UTC)</TableHead>
                  <TableHead>Opened (UTC)</TableHead>
                  <TableHead>Athlete</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tickets.map((ticket) => (
                  <TableRow key={ticket.number}>
                    <TableCell>
                      <TicketLink
                        number={ticket.number}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        Ticket {ticket.number}
                      </TicketLink>
                      {ticket.automatic && (
                        <Badge variant="secondary" className="ml-2">
                          Automatic
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <time dateTime={ticket.lastMailAt}>
                        {formatTime(ticket.lastMailAt)}
                      </time>
                    </TableCell>
                    <TableCell>
                      <time dateTime={ticket.openedAt}>
                        {formatTime(ticket.openedAt)}
                      </time>
                    </TableCell>
                    <TableCell>
                      {ticket.matched ? (
                        'Found by the address'
                      ) : (
                        <span className="text-muted">None found</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        {(page > 1 || more) && (
          <div className="mt-6 flex gap-2">
            {page > 1 && (
              <Button asChild variant="outline">
                <a href={hrefOf(state, page - 1)}>Newer tickets</a>
              </Button>
            )}
            {more && (
              <Button asChild variant="outline">
                <a href={hrefOf(state, page + 1)}>Older tickets</a>
              </Button>
            )}
          </div>
        )}
      </main>
    </>
  )
}

export default Page
