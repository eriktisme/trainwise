import { describe, expect, it } from 'vitest'

import { ERASERS } from '@/domain/erasure'

import { KEPT } from '@/tests/kept'

import { COPIERS } from '.'

const LOCKS = 'which job is at work, and nothing about the Athlete'

const NOT_WRITTEN = 'how the mail servers told emails apart, which nobody wrote'

/** Every table in the app's schemas that is not in the Data Copy, with why. */
const TABLES_LEFT_OUT: Readonly<Record<string, string>> = {
  'athletes.erased_users': 'who was just erased, and so has no Data Copy',
  'coaching.batches':
    "IDs of questions on their way to Anthropic, kept only to delete them there; the question and its answer are in the Athlete's turns",
  'coaching.lost_sends':
    'IDs of a send to Anthropic whose answer was lost, kept only to delete it there; the question is a turn of its own',
  'drizzle.__drizzle_migrations': 'the record of applied migrations',
  'outbox.handled_messages': 'IDs of background work already done',
  'outbox.messages':
    'background work to do, as IDs of rows the Data Copy holds itself',
  'providers.delivery_leases': LOCKS,
  'providers.revocations':
    'a sealed token to end a connection with, kept only once its Athlete is erased',
  'season_log.subscribers':
    'an address someone gave the waitlist, tied to no account; the docs say it is left out',
  'support.full_hours': 'an hour in which too much email came, about no one',
  'support.sendings':
    'how the sending of a reply went, which the copy says beside the reply',
  'training.update_counters': 'a counter for the order of Updates',
}

/** Every column left out of a table that is copied, with why. */
const COLUMNS_LEFT_OUT: Readonly<Record<string, string>> = {
  'athletes.export_tokens.tokenHash': 'the fingerprint of a key',
  'coaching.turns.costMicros': 'what TrainWise paid for the answer',
  'coaching.turns.heldMicros': 'what TrainWise set aside for the answer',
  'coaching.turns.messages':
    "the turn in the model's own format, with words that were never shown as an answer; the question, the answer and each tool call are copied",
  'console.audit_lines.erased': 'false for everyone who still has an account',
  'console.audit_lines.id': 'a number across everyone, which says nothing',
  'console.audit_lines.operator': 'who it was, a person at TrainWise',
  'providers.connections.sealedAccessToken': "a key to the Athlete's account",
  'providers.connections.sealedRefreshToken': "a key to the Athlete's account",
  'support.messages.automatic': NOT_WRITTEN,
  'support.messages.confirmed':
    'always true, since an email not confirmed is left out',
  'support.messages.fingerprint': NOT_WRITTEN,
  'support.messages.fromName':
    'what the sender called themselves, which is not checked',
  'support.messages.messageId': NOT_WRITTEN,
  'support.tickets.automatic': NOT_WRITTEN,
  'support.tickets.confirmed': 'about the first email, which may be left out',
  'support.tickets.lastMailAt': 'about the last email, which may be left out',
  'support.tickets.matchTriedAt': 'when TrainWise last looked whose it is',
  'support.tickets.sender': 'about the first email, which may be left out',
  'wellness.readiness.engineInputHash': 'a fingerprint of the input beside it',
}

const copied = Object.values(COPIERS).flat()

describe('the Data Copy', () => {
  it('holds every table of the app, or leaves it out for a reason', () => {
    const names = new Set(copied.map(({ name }) => name))

    expect(
      [...ERASERS.flatMap(({ tables }) => tables), ...Object.keys(KEPT)].filter(
        (table) => !names.has(table) && !(table in TABLES_LEFT_OUT)
      )
    ).toEqual([])
    expect(
      Object.keys(TABLES_LEFT_OUT).filter((table) => names.has(table))
    ).toEqual([])
  })

  it('holds every column of a table, but those left out for a reason', () => {
    expect(
      copied
        .flatMap(({ name, leftOut }) =>
          leftOut.map((left) => `${name}.${left}`)
        )
        .toSorted()
    ).toEqual(Object.keys(COLUMNS_LEFT_OUT).toSorted())
  })

  it('holds no column named as a key or a token is', () => {
    expect(
      copied.flatMap(({ name, columns }) =>
        columns
          .filter((column) => /sealed|secret|token|hash|password/i.test(column))
          .map((column) => `${name}.${column}`)
      )
    ).toEqual([])
  })
})
