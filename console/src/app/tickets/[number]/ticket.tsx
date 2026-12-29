'use client'

import type {
  Ticket as OneTicket,
  TicketMessage,
  TicketState,
} from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import { useActionState, useState, useTransition } from 'react'

import { formatTime } from '../../../audit/time'
import { whyWords } from '../../../audit/words'
import { REASON_FIELD, TICKET_FIELD } from '../../../audit/why'
import { openAthlete } from '../../athletes/[id]/actions'
import { Opened as OpenedAthlete } from '../../athletes/[id]/athlete'
import { useOpenedByPress } from '../../opened'
import { moveTicket, openTicket, type OpenedTicket } from './actions'

const STATE_WORDS: Readonly<Record<TicketState, string>> = {
  open: 'Open',
  waiting: 'Waiting on the athlete',
  closed: 'Closed',
}

/** One Ticket, read only once the operator presses it, in the list, in the search or here, since that writes an audit line. */
export const Ticket = ({ number }: { readonly number: number }) => {
  const pressed = useOpenedByPress().byPath[`/tickets/${number}`]
  const [opened, open, opening] = useActionState(
    (): Promise<OpenedTicket> =>
      openTicket(number).catch(() => ({ status: 'failed' as const })),
    null
  )
  if (pressed !== undefined && 'ticket' in pressed)
    return <Opened key={pressed.at} ticket={pressed.ticket} />
  if (opened?.status === 'opened') return <Opened ticket={opened.ticket} />
  return (
    <>
      <h1 className="text-xl font-semibold">Ticket {number}</h1>
      <form action={open} className="mt-6 flex flex-col items-start gap-4">
        <p className="text-sm">
          Recorded as:{' '}
          {whyWords({ reason: 'answering_ticket', ticketNumber: number })}
        </p>
        <Button type="submit" disabled={opening}>
          {opening ? 'Opening' : 'Open'}
        </Button>
        <p role="status" className="text-sm empty:hidden">
          {opened?.status === 'not found' &&
            'There is no ticket with this number. It may have been deleted with its Athlete, or a year after it was closed.'}
          {opened?.status === 'failed' &&
            'The ticket could not be opened. Try again; the fault is in the logs.'}
        </p>
      </form>
    </>
  )
}

const Opened = ({ ticket }: { readonly ticket: OneTicket }) => (
  <div className="grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
    <div>
      <Head number={ticket.number} opened={ticket.state} />
      <ol className="mt-6 flex flex-col gap-4">
        {ticket.messages.map((message, index) => (
          <li key={message.id}>
            <Message
              message={message}
              subjectBefore={ticket.messages[index - 1]?.subject}
            />
          </li>
        ))}
      </ol>
    </div>
    <aside aria-label="The Athlete this may be about">
      {ticket.athleteId === null ? (
        <>
          <h2 className="text-xl font-semibold">No Athlete found</h2>
          <p className="mt-2 max-w-prose text-sm text-pretty text-muted">
            This address was on no Athlete&apos;s account. Ask which email they
            sign in with, and search for that one above. TrainWise looks again
            every night.
          </p>
        </>
      ) : (
        <>
          <p className="mb-6 max-w-2xl rounded-xl bg-caution-soft p-4 text-sm text-pretty">
            The sender&apos;s address was on this Athlete&apos;s account when
            TrainWise looked it up, and may not be now. That does not prove they
            wrote it.
          </p>
          <AthleteBeside id={ticket.athleteId} ticketNumber={ticket.number} />
        </>
      )}
    </aside>
  </div>
)

/** Its Athlete, opened by one press, for the ticket being answered. */
const AthleteBeside = ({
  id,
  ticketNumber,
}: {
  readonly id: string
  readonly ticketNumber: number
}) => {
  const [opened, open, opening] = useActionState(
    (_before: unknown, form: FormData) =>
      openAthlete(id, null, form).catch(() => null),
    undefined
  )
  if (opened?.status === 'opened')
    return <OpenedAthlete page={opened.page} why={opened.why} Heading="h2" />
  return (
    <form action={open} className="flex flex-col items-start gap-4">
      <div>
        <h2 className="text-xl font-semibold">Athlete</h2>
        <p className="mt-2 font-mono text-sm text-muted">{id}</p>
      </div>
      <input type="hidden" name={REASON_FIELD} value="answering_ticket" />
      <input type="hidden" name={TICKET_FIELD} value={ticketNumber} />
      <Button type="submit" disabled={opening}>
        {opening ? 'Opening the Athlete' : 'Open the Athlete'}
      </Button>
      <p role="status" className="text-sm empty:hidden">
        {opened?.status === 'not found' && 'This Athlete no longer exists.'}
        {opened === null &&
          'The Athlete could not be opened. Try again; the fault is in the logs.'}
      </p>
    </form>
  )
}

const focus = (heading: HTMLElement | null) => heading?.focus()

const Head = ({
  number,
  opened,
}: {
  readonly number: number
  readonly opened: TicketState
}) => {
  const [state, setState] = useState(opened)
  const [said, setSaid] = useState<string | null>(null)
  const [moving, start] = useTransition()
  const to = state === 'closed' ? 'open' : 'closed'
  const move = () =>
    start(async () => {
      const now = await moveTicket(number, to).catch(() => 'failed' as const)
      setSaid(
        now === null
          ? 'This ticket no longer exists.'
          : now === 'failed'
            ? `The console got no answer, so the ticket may still be ${to === 'closed' ? 'open' : 'closed'}. Try again; the fault is in the logs.`
            : null
      )
      if (now !== null && now !== 'failed') setState(now)
    })
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {/* What was pressed is gone, so the keyboard and a screen reader go on from here. */}
        <h1
          ref={focus}
          tabIndex={-1}
          className="mr-1 text-xl font-semibold outline-none"
        >
          Ticket {number}
        </h1>
        <Badge variant="secondary">{STATE_WORDS[state]}</Badge>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={moving}
          onClick={move}
        >
          {to === 'closed' ? 'Close ticket' : 'Open again'}
        </Button>
      </div>
      <p role="status" className="mt-3 text-sm text-pretty empty:hidden">
        {said}
      </p>
    </>
  )
}

const filesWords = (count: number): string =>
  count === 1
    ? '1 file came with this email. TrainWise did not keep it.'
    : `${count} files came with this email. TrainWise did not keep them.`

// Text alone: React escapes it, so nothing in an email becomes markup, a link or a picture.
const Message = ({
  message,
  subjectBefore,
}: {
  readonly message: TicketMessage
  readonly subjectBefore?: string
}) => (
  <article className="rounded-xl border border-border text-sm">
    <header className="border-b border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 wrap-anywhere">
          {message.fromName !== '' && (
            <bdi className="mr-1.5 font-medium">{message.fromName}</bdi>
          )}
          <bdi className="text-muted">
            {message.fromAddress ?? 'No address that could be read'}
          </bdi>
        </p>
        <time dateTime={message.receivedAt} className="text-muted">
          {formatTime(message.receivedAt)} UTC
        </time>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Badge variant={message.confirmed ? 'secondary' : 'destructive'}>
          {message.confirmed ? 'Address confirmed' : 'Address not confirmed'}
        </Badge>
        {message.automatic && <Badge variant="secondary">Automatic</Badge>}
      </div>
    </header>
    <div className="p-4">
      {message.subject !== subjectBefore && (
        <h2 dir="auto" className="mb-3 font-semibold wrap-anywhere">
          {message.subject === '' ? (
            <span className="font-normal text-muted">No subject</span>
          ) : (
            message.subject
          )}
        </h2>
      )}
      {message.body === '' ? (
        <p className="text-muted">This email has no text.</p>
      ) : (
        // Scrolls by itself, so one very long email never buries the next.
        <div
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A keyboard scrolls it only once it has focus.
          tabIndex={0}
          role="region"
          aria-label="Text of the email"
          dir="auto"
          className="max-h-[70vh] overflow-y-auto leading-relaxed whitespace-pre-wrap wrap-anywhere outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {message.body}
        </div>
      )}
      {(message.cut || message.attachments > 0) && (
        <div className="mt-4 flex flex-col gap-1 border-t border-border pt-4 text-muted">
          {message.cut && (
            <p>This email was longer. TrainWise kept only its beginning.</p>
          )}
          {message.attachments > 0 && <p>{filesWords(message.attachments)}</p>}
        </div>
      )}
    </div>
  </article>
)
