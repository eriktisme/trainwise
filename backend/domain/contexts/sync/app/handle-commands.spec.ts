import type { Command, CommandAnswer } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  ACCEPTED,
  type CommandHandlers,
  type CommandOutcome,
  refused,
  refusedForNow,
} from '../domain/command'
import { handleCommands } from './handle-commands'
import type { InTransaction } from './ports'

/** What a handler writes: names of what it did, committed only with its transaction. */
type Writes = string[]

/** An in-memory store with a ledger, whose transactions keep nothing when they throw. */
const store = (isLate: (part: string) => boolean = () => false) => {
  const ledger = new Map<string, CommandOutcome | null>()
  const committed: string[] = []
  const inTransaction: InTransaction<Writes> = async (work) => {
    const writes: Writes = []
    const claims = new Map<string, CommandOutcome | null>()
    const result = await work({
      ledger: {
        claim: async (id) => {
          const stored = ledger.get(id)
          if (stored === null) throw new Error('A claim was left unanswered.')
          if (stored !== undefined) return { claimed: false, outcome: stored }
          claims.set(id, null)
          return { claimed: true }
        },
        settle: async (id, outcome) => {
          claims.set(id, outcome)
        },
      },
      attempt: async (handle) => {
        const attempted: Writes = []
        const outcome = await handle(attempted, {
          keep: async ({ parts }) => ({
            late: parts.filter(isLate),
            overtakes: false,
          }),
        })
        if (outcome.status === 'accepted') writes.push(...attempted)
        return outcome
      },
    })
    for (const [id, outcome] of claims) ledger.set(id, outcome)
    committed.push(...writes)
    return result
  }
  return { inTransaction, committed }
}

const command = (id: string, outcome: string, name = 'noop'): Command => ({
  id: `0193a1b2-0000-7000-8000-00000000000${id}`,
  name,
  payload: { outcome },
  createdAt: '2026-12-07T09:30:00.000Z',
})

// Like the real noop: it writes first, then accepts, refuses or throws as asked.
const handlers: CommandHandlers<Writes> = {
  noop: async (writes, { outcome }, { id }) => {
    writes.push(id)
    if (outcome === 'fail') throw new Error('asked to fail')
    if (outcome === 'refuse')
      return refused('asked to refuse', 'TrainWise refused this change.')
    return ACCEPTED
  },
}

const send = async (
  { inTransaction }: ReturnType<typeof store>,
  commands: Command[],
  chosen: CommandHandlers<Writes> = handlers
) => {
  const failed: string[] = []
  const answers = await handleCommands({
    commands,
    sender: { phone: 'phone' },
    handlers: chosen,
    inTransaction,
    onError: (_, { id }) => failed.push(id),
  })
  return { answers, failed }
}

const statuses = (answers: CommandAnswer[]) =>
  answers.map((answer) => answer.status)

describe('handleCommands', () => {
  it('handles Commands in the order sent, and stops at the first that fails', async () => {
    const commands = store()
    const [first, second, failing, after] = [
      command('1', 'accept'),
      command('2', 'accept'),
      command('3', 'fail'),
      command('4', 'accept'),
    ]

    const { answers, failed } = await send(commands, [
      first,
      second,
      failing,
      after,
    ])

    expect(answers.map(({ id }) => id)).toEqual([first.id, second.id])
    expect(failed).toEqual([failing.id])
    expect(commands.committed).toEqual([first.id, second.id])
  })

  it('handles a Command sent again once, and answers it the same', async () => {
    const commands = store()
    const accepted = command('1', 'accept')
    const refusal = command('2', 'refuse')

    const once = await send(commands, [accepted, refusal])
    const again = await send(commands, [accepted, refusal])

    expect(again.answers).toEqual(once.answers)
    expect(commands.committed).toEqual([accepted.id])
  })

  it('answers a refusal with its reason', async () => {
    const commands = store()
    const refusal = command('1', 'refuse')

    const { answers } = await send(commands, [refusal])

    expect(answers).toEqual([
      {
        id: refusal.id,
        status: 'refused',
        reason: 'asked to refuse',
        message: 'TrainWise refused this change.',
      },
    ])
  })

  it('handles a Command it once refused as unknown, once it has a handler for it', async () => {
    const commands = store()
    const later = command('1', 'accept')

    const before = await send(commands, [later], {})
    const after = await send(commands, [later])

    expect(before.answers[0]).toMatchObject({ reason: 'unknown command' })
    expect(after.answers).toEqual([{ id: later.id, status: 'accepted' }])
  })

  it('refuses a Command it has no handler for, and carries on with the next', async () => {
    const commands = store()

    const { answers } = await send(
      commands,
      [command('1', 'accept', 'launchRocket'), command('2', 'accept')],
      handlers
    )
    const withoutNoop = await send(commands, [command('3', 'accept')], {})

    expect(answers[0]).toMatchObject({
      status: 'refused',
      reason: 'unknown command',
    })
    expect(statuses(answers)).toEqual(['refused', 'accepted'])
    expect(withoutNoop.answers[0]).toMatchObject({ reason: 'unknown command' })
  })

  it('keeps no refusal for now, so the same Command sent again can still be accepted', async () => {
    const commands = store()
    const busy = command('1', 'accept')
    let budgetLeft = false
    const budgeted: CommandHandlers<Writes> = {
      noop: async (writes, payload, facts) =>
        budgetLeft
          ? (handlers.noop?.(writes, payload, facts) ?? ACCEPTED)
          : refusedForNow('too busy', 'Try again in a minute.'),
    }

    const first = await send(commands, [busy, command('2', 'accept')], budgeted)
    budgetLeft = true
    const again = await send(commands, [busy], budgeted)

    expect(statuses(first.answers)).toEqual(['refused', 'refused'])
    expect(first.answers[0]).not.toHaveProperty('remembered')
    expect(again.answers).toEqual([{ id: busy.id, status: 'accepted' }])
    expect(commands.committed).toEqual([busy.id])
  })

  it('refuses a payload that does not fit its Command', async () => {
    const commands = store()

    const { answers } = await send(commands, [command('1', 'explode')])

    expect(answers[0]).toMatchObject({
      status: 'refused',
      reason: 'invalid payload',
    })
    expect(commands.committed).toEqual([])
  })

  it('passes on the pain of a late "it hurt", and keeps only the newer answer', async () => {
    const commands = store((part) => part.startsWith('question:'))
    const id = '0193a1b2-0000-7000-8000-000000000009'
    const pain = { id, area: 'knee', severity: 'mild', changesMovement: false }
    const write =
      (name: string) =>
      async (writes: Writes): Promise<CommandOutcome> => {
        writes.push(name)
        return ACCEPTED
      }

    const { answers } = await send(
      commands,
      [
        {
          ...command('1', 'accept', 'answerActivityQuestion'),
          payload: { activityId: id, answer: 'it-hurt', pain },
        },
      ],
      {
        answerActivityQuestion: write('answer'),
        reportPain: write('pain report'),
      }
    )

    expect(statuses(answers)).toEqual(['accepted'])
    expect(commands.committed).toEqual(['pain report'])
  })
})
