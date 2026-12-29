'use client'

import type {
  EmailOutcome,
  Ticket as OneTicket,
  TicketMessage,
  TicketReply,
  TicketReplyDraft,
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
import { useUnsaved } from '../../unsaved'
import { moveTicket, openTicket, type OpenedTicket, sendReply } from './actions'
import { Reply, Writing } from './replies'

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
      <Thread ticket={ticket} />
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

const blank = () => ({ id: crypto.randomUUID(), text: '' })

const SENT_WORDS: Readonly<Record<EmailOutcome['outcome'], string>> = {
  sent: 'The reply was sent.',
  failed: 'The reply was not sent. It stands above, with the reason.',
  unsure: 'The reply may not have been sent. It stands above.',
}

const DELETED_WORDS: Readonly<Record<EmailOutcome['outcome'], string>> = {
  sent: 'The reply was sent, and this ticket has been deleted since.',
  failed: 'This ticket has been deleted, and the reply was not sent.',
  unsure:
    'This ticket has been deleted. The reply may have been sent before that.',
}

/** What was written on both sides, and the reply being written. */
const Thread = ({ ticket }: { readonly ticket: OneTicket }) => {
  const [state, setState] = useState(ticket.state)
  const [messages, setMessages] = useState(ticket.messages)
  const [replies, setReplies] = useState(ticket.replies)
  const [draft, setDraft] = useState(blank)
  const [said, setSaid] = useState('')
  const [newerEmail, setNewerEmail] = useState(false)
  const [sending, start] = useTransition()
  useUnsaved(draft.text.trim() !== '')
  const answered = messages.findLast(({ fromAddress }) => fromAddress !== null)
  const newest = messages.at(-1)
  const wroteAgain = (reply: TicketReply) =>
    messages
      .slice(messages.findIndex(({ id }) => id === reply.answers) + 1)
      .some(({ automatic }) => !automatic)
  const send = (sent: Omit<TicketReplyDraft, 'newest'>, to: string) => {
    if (newest === undefined) return
    setSaid('')
    start(async () => {
      const now = await sendReply(ticket.number, {
        ...sent,
        newest: newest.id,
      }).catch(() => 'fault' as const)
      if (now === null) {
        setSaid('This ticket no longer exists, so nothing was sent now.')
        return
      }
      if (now === 'fault') {
        setSaid(
          'The console got no answer, so the reply may or may not have been sent. Send it again as it stands: TrainWise sends no reply twice that it knows went out. The fault is in the logs.'
        )
        return
      }
      if (now.outcome === 'newer email') {
        setSaid('A newer email has come in, so nothing was sent now.')
        setNewerEmail(true)
        return
      }
      if (now.outcome === 'deleted') {
        setSaid(DELETED_WORDS[now.email])
        return
      }
      setSaid(
        `${SENT_WORDS[now.outcome]}${now.newerEmail ? ' A newer email has come in.' : ''}`
      )
      setNewerEmail(now.newerEmail)
      setState(now.state)
      setReplies((before) => {
        const known = before.find(({ id }) => id === sent.id)
        const reply: TicketReply = {
          id: sent.id,
          answers: sent.answers,
          to,
          body: sent.text,
          writtenAt: known?.writtenAt ?? new Date().toISOString(),
          outcome: now.outcome,
          failure: now.failure,
        }
        return known === undefined
          ? [...before, reply]
          : before.map((one) => (one.id === sent.id ? reply : one))
      })
      setDraft((current) => (current.id === sent.id ? blank() : current))
    })
  }
  // Opens the Ticket again under a line of its own, and keeps what is being written.
  const showNewer = () =>
    start(async () => {
      const again = await openTicket(ticket.number).catch(() => null)
      if (again?.status !== 'opened') {
        setSaid(
          'The newer email could not be shown. Try again; the fault is in the logs.'
        )
        return
      }
      setMessages(again.ticket.messages)
      setReplies(again.ticket.replies)
      setState(again.ticket.state)
      setNewerEmail(false)
      setSaid('The newer email is shown above.')
    })
  const thread = [
    ...messages.map((message, index) => ({
      at: message.receivedAt,
      id: message.id,
      shown: (
        <Message
          message={message}
          subjectBefore={messages[index - 1]?.subject}
        />
      ),
    })),
    ...replies.map((reply) => ({
      at: reply.writtenAt,
      id: reply.id,
      shown: (
        <Reply
          number={ticket.number}
          reply={reply}
          wroteAgain={wroteAgain(reply)}
          sending={sending}
          onSend={() =>
            send(
              { id: reply.id, answers: reply.answers, text: reply.body },
              reply.to
            )
          }
        />
      ),
    })),
  ].toSorted((one, other) => one.at.localeCompare(other.at))
  return (
    <>
      <Head number={ticket.number} state={state} onMoved={setState} />
      <ol className="mt-6 flex flex-col gap-4">
        {thread.map(({ id, shown }) => (
          <li key={id}>{shown}</li>
        ))}
      </ol>
      {answered === undefined ? (
        <p className="mt-8 text-sm text-pretty text-muted">
          This ticket has no address to reply to.
        </p>
      ) : (
        <Writing
          number={ticket.number}
          answered={answered}
          text={draft.text}
          sending={sending}
          // Another text is another reply, so it gets its own ID.
          onWrite={(text) => setDraft({ ...blank(), text })}
          onSend={() =>
            send({ ...draft, answers: answered.id }, answered.fromAddress ?? '')
          }
        />
      )}
      {/* Always there, so a screen reader hears what is put in it. */}
      <p role="status" className="text-sm text-pretty not-empty:mt-3">
        {said}
      </p>
      {newerEmail && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          disabled={sending}
          onClick={showNewer}
        >
          Show it
        </Button>
      )}
    </>
  )
}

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
  state,
  onMoved,
}: {
  readonly number: number
  readonly state: TicketState
  readonly onMoved: (state: TicketState) => void
}) => {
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
      if (now !== null && now !== 'failed') onMoved(now)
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
