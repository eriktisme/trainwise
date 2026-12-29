import { describe, expect, it } from 'vitest'

import { ERASERS } from '@/domain/erasure'

import { COPIERS } from '.'

const LOCKS = 'which job is at work, and nothing about the Athlete'

/** Every table that may hold an Athlete's rows and is not in their Data Copy, with why. */
const TABLES_LEFT_OUT: Readonly<Record<string, string>> = {
  'coaching.batches':
    "IDs of questions on their way to Anthropic, kept only to delete them there; the question and its answer are in the Athlete's turns",
  'console.audit_lines':
    "what operators did in the support console: TrainWise's own record, which names the operator",
  'outbox.handled_messages': 'IDs of background work already done',
  'outbox.messages':
    'background work to do, as IDs of rows the Data Copy holds itself',
  'providers.delivery_leases': LOCKS,
  'training.update_counters': 'a counter for the order of Updates',
}

/** Every column left out of a table that is copied, with why. */
const COLUMNS_LEFT_OUT: Readonly<Record<string, string>> = {
  'athletes.export_tokens.tokenHash': 'the fingerprint of a key',
  'coaching.turns.costMicros': 'what TrainWise paid for the answer',
  'coaching.turns.heldMicros': 'what TrainWise set aside for the answer',
  'coaching.turns.messages':
    "the turn in the model's own format, with words that were never shown as an answer; the question, the answer and each tool call are copied",
  'providers.connections.sealedAccessToken': "a key to the Athlete's account",
  'providers.connections.sealedRefreshToken': "a key to the Athlete's account",
  'wellness.readiness.engineInputHash': 'a fingerprint of the input beside it',
}

const copied = Object.values(COPIERS).flat()

describe('the Data Copy', () => {
  it('holds every table an eraser empties, or leaves it out for a reason', () => {
    const names = new Set(copied.map(({ name }) => name))

    expect(
      ERASERS.flatMap(({ tables }) => tables).filter(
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
