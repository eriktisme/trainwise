'use client'

import type { Ticket, TicketReply } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import { Textarea } from '@repo/ui/components/textarea'
import { type ReactNode, useId, useState } from 'react'

import { FAILURE_WORDS } from '../../../audit/email-words'
import { formatTime } from '../../../audit/time'
import { whyWords } from '../../../audit/words'

const OUTCOMES = {
  sent: { badge: 'Sent', variant: 'secondary' },
  failed: { badge: 'Not sent', variant: 'destructive' },
  unsure: { badge: 'May not have been sent', variant: 'destructive' },
} as const

const recordedAs = (number: number) =>
  whyWords({ reason: 'answering_ticket', ticketNumber: number })

/** Asks before an email goes out. */
const Confirm = ({
  children,
  button,
  onCancel,
  onConfirm,
}: {
  readonly children: ReactNode
  readonly button: string
  readonly onCancel: () => void
  readonly onConfirm: () => void
}) => (
  <div className="flex flex-col gap-3">
    <div className="flex flex-col gap-1 text-pretty wrap-anywhere">
      {children}
    </div>
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button size="sm" onClick={onConfirm}>
        {button}
      </Button>
    </div>
  </div>
)

/** A reply in its place in the thread, to send again when it did not go out. */
export const Reply = ({
  number,
  reply,
  sending,
  onSend,
}: {
  readonly number: number
  readonly reply: TicketReply
  readonly sending: boolean
  readonly onSend: () => void
}) => {
  const [asking, setAsking] = useState(false)
  const { badge, variant } = OUTCOMES[reply.outcome]
  return (
    <article className="rounded-xl border border-border bg-surface text-sm">
      <header className="border-b border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 wrap-anywhere">
            <span className="font-medium">Reply</span>{' '}
            <span className="text-muted">
              to <bdi>{reply.to}</bdi>
            </span>
          </p>
          <time dateTime={reply.writtenAt} className="text-muted">
            {formatTime(reply.writtenAt)} UTC
          </time>
        </div>
        <Badge variant={variant} className="mt-2">
          {badge}
        </Badge>
      </header>
      <p
        dir="auto"
        className="p-4 leading-relaxed whitespace-pre-wrap wrap-anywhere"
      >
        {reply.body}
      </p>
      {reply.outcome !== 'sent' && (
        <div className="border-t border-border p-4">
          {asking ? (
            <Confirm
              button="Send again now"
              onCancel={() => setAsking(false)}
              onConfirm={() => {
                setAsking(false)
                onSend()
              }}
            >
              {reply.outcome === 'unsure' && (
                <p>If the first one did go out, they get it twice.</p>
              )}
              <p>Recorded as: {recordedAs(number)}</p>
            </Confirm>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <p className="text-pretty">
                {reply.outcome === 'unsure'
                  ? 'Cloudflare gave no clear answer. After a minute you can send it again.'
                  : reply.failure !== null && FAILURE_WORDS[reply.failure]}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={sending}
                onClick={() => setAsking(true)}
              >
                {sending ? 'Sending' : 'Send again'}
              </Button>
            </div>
          )}
        </div>
      )}
    </article>
  )
}

/** Writes a reply to the Ticket's newest email. */
export const Writing = ({
  number,
  answered,
  text,
  sending,
  onWrite,
  onSend,
}: {
  readonly number: number
  readonly answered: Ticket['messages'][number]
  readonly text: string
  readonly sending: boolean
  readonly onWrite: (text: string) => void
  readonly onSend: () => void
}) => {
  const id = useId()
  const [asking, setAsking] = useState(false)
  return (
    <form
      className="mt-8 flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        setAsking(true)
      }}
    >
      <label htmlFor={id} className="text-base font-semibold">
        Reply
      </label>
      <Textarea
        id={id}
        dir="auto"
        className="min-h-40 leading-relaxed"
        required
        maxLength={10_000}
        readOnly={asking || sending}
        value={text}
        onChange={(event) => onWrite(event.target.value)}
      />
      {asking ? (
        <Confirm
          button="Send now"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false)
            onSend()
          }}
        >
          <p>
            Goes to <bdi className="font-medium">{answered.fromAddress}</bdi>
            {answered.confirmed
              ? '.'
              : ', which is not confirmed, so someone else may have written from it.'}
          </p>
          <p>Recorded as: {recordedAs(number)}</p>
        </Confirm>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 text-muted wrap-anywhere">
            To <bdi>{answered.fromAddress}</bdi>
          </p>
          <Button
            type="submit"
            className="shrink-0"
            disabled={sending || text.trim() === ''}
          >
            {sending ? 'Sending' : 'Send reply'}
          </Button>
        </div>
      )}
    </form>
  )
}
