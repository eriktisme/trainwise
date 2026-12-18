import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta'
import { describe, expect, it } from 'vitest'

import { clearedToolUses, KEPT_TOOL_CHARS } from './history'

// A minute apart, so the prompt cache each turn wrote still holds for the next.
const startOf = (n: number) =>
  new Date(Date.parse('2026-12-15T08:00:00Z') + n * 60_000)

// One answered turn that read a tool answering `chars` characters.
const messagesOf = (n: number, chars: number): BetaMessageParam[] => [
  { role: 'user', content: `Question ${n}` },
  { role: 'system', content: 'Today is 2026-12-15.' },
  {
    role: 'assistant',
    content: [{ type: 'tool_use', id: `toolu_${n}`, name: 'week', input: {} }],
  },
  {
    role: 'user',
    content: [
      {
        type: 'tool_result',
        tool_use_id: `toolu_${n}`,
        content: 'x'.repeat(chars),
      },
    ],
  },
  { role: 'assistant', content: [{ type: 'text', text: `Answer ${n}` }] },
]

// The kept turns of a Conversation, and when the next one starts.
const conversation = (turns: number, chars: number) =>
  [
    Array.from({ length: turns }, (_, n) => ({
      startedAt: startOf(n),
      messages: messagesOf(n, chars),
    })),
    startOf(turns),
  ] as const

describe('bounding what a Conversation sends', () => {
  it('clears nothing while the tool answers kept stay within the bound', () => {
    expect(clearedToolUses(...conversation(2, KEPT_TOOL_CHARS / 3))).toBe(0)
  })

  it('clears every older tool answer at once past the bound, and the same ones each turn until it passes again', () => {
    const chars = KEPT_TOOL_CHARS * 0.4

    const each = [3, 4, 5, 6].map((turns) =>
      clearedToolUses(...conversation(turns, chars))
    )

    expect(each).toEqual([3, 3, 3, 6])
  })
})
