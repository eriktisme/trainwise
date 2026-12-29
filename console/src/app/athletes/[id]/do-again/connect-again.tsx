'use client'

import type { ConnectAgain as Asked } from '@repo/contracts'
import { useState, useTransition } from 'react'

import { FAILURE_WORDS } from '../../../../audit/email-words'
import { formatTime } from '../../../../audit/time'
import type { Look } from '../tabs/tab'
import { emailToConnectAgain } from './actions'
import { ActionItem } from './action-item'
import { FAULT, GONE } from './result'
import { SYNTHETIC } from './words'

const ASKED: Readonly<Record<Exclude<Asked['outcome'], 'failed'>, string>> = {
  sent: 'The email was sent. The check says when they have connected again.',
  unsure:
    'Cloudflare gave no clear answer, so the email may or may not have been sent. The fault is in Sentry.',
  'already asked':
    'Already asked for within the last minute, so nothing was sent now.',
  'nothing lost':
    'Nothing was sent: every Connection works again. Run the checks again to see it.',
  'no address':
    'Nothing was sent: their account has no confirmed email address.',
  unavailable:
    'Nothing was sent: Clerk, which has their address, gave no answer. Try again in a minute.',
  synthetic: SYNTHETIC,
}

const askedWords = (asked: Asked): string =>
  asked.outcome === 'failed'
    ? `The email was not sent. ${asked.failure === null ? '' : FAILURE_WORDS[asked.failure]}`
    : ASKED[asked.outcome]

/** Emails an Athlete who lost a Connection where to connect it again. The console never gets their address. */
export const ConnectAgain = ({
  look,
  names,
}: {
  readonly look: Look
  /** What they lost, as an operator reads it. */
  readonly names: string
}) => {
  const [said, setSaid] = useState<{
    readonly at: string
    readonly words: string
  } | null>(null)
  const [doing, start] = useTransition()
  const confirm = () => {
    setSaid(null)
    start(async () => {
      const asked = await emailToConnectAgain(look).catch(
        () => 'fault' as const
      )
      setSaid({
        at: new Date().toISOString(),
        words:
          asked === null ? GONE : asked === 'fault' ? FAULT : askedWords(asked),
      })
    })
  }
  return (
    <ActionItem
      title={`Ask to connect ${names} again`}
      does="Emails the address on their account a link to their connections in the app."
      button="Send email"
      doing={doing ? 'Sending' : null}
      why={look.why}
      onConfirm={confirm}
      result={
        said !== null && (
          <p className="text-pretty">
            <time dateTime={said.at}>{formatTime(said.at)} UTC</time>:{' '}
            {said.words}
          </p>
        )
      }
    />
  )
}
