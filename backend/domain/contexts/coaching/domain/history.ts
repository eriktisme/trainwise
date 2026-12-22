import type {
  BetaContextManagementConfig,
  BetaMessageParam,
} from '@anthropic-ai/sdk/resources/beta'

/**
 * How many characters of tool answers a Conversation sends uncleared before
 * the older ones are cleared, about 15,000 tokens at the 4 characters a token
 * `spend.ts` estimates with: a few turns of reading, such as one
 * `workout_options` answer of up to 13,000 characters.
 */
export const KEPT_TOOL_CHARS = 60_000

/** The beta that lets the API clear old tool answers before the model reads them. */
export const CLEARING_BETA = 'context-management-2025-06-27'

const toolUsesIn = (messages: readonly BetaMessageParam[]) =>
  messages.reduce(
    (sum, message) =>
      message.role === 'assistant' && typeof message.content !== 'string'
        ? sum +
          message.content.filter((block) => block.type === 'tool_use').length
        : sum,
    0
  )

const toolAnswerCharsIn = (messages: readonly BetaMessageParam[]) =>
  messages.reduce(
    (sum, message) =>
      message.role === 'user' && typeof message.content !== 'string'
        ? sum +
          message.content
            .filter((block) => block.type === 'tool_result')
            .reduce(
              (chars, block) => chars + JSON.stringify(block.content).length,
              0
            )
        : sum,
    0
  )

/**
 * How long after a turn starts the prompt cache it wrote has surely expired:
 * its last call is sent within the turn's 6-minute deadline, and the cache
 * lasts 5 minutes after the last call that used it. Most questions come later
 * than that: in production from 15 to 18 December 2026 only 1 in 9 came within
 * 5 minutes of the one before, by the `coach turn used` log lines.
 */
export const CACHE_GONE_MS = 11 * 60_000

/** A turn of the Conversation as it was kept: when it started, and the messages it added. */
export interface KeptTurn {
  readonly startedAt: Date
  readonly messages: readonly BetaMessageParam[]
}

/**
 * How many of the Conversation's oldest tool uses to clear for the turn
 * starting at `startedAt`. Every one before a turn is cleared at once when
 * the turn starts after the prompt cache has expired, since all of it is
 * written to the cache again anyway, or when the tool answers kept since the
 * last clearing pass `KEPT_TOOL_CHARS`. Each turn's count depends only on
 * the turns before it and when it started, so a turn soon after clears what
 * the last one did, and the prompt cache holds in between.
 */
export const clearedToolUses = (
  turns: readonly KeptTurn[],
  startedAt: Date
) => {
  let cleared = 0
  let seen = 0
  let kept = 0
  let previous: Date | undefined
  const jumps = (at: Date) =>
    kept > KEPT_TOOL_CHARS ||
    (previous !== undefined &&
      at.getTime() - previous.getTime() > CACHE_GONE_MS)
  for (const turn of turns) {
    if (jumps(turn.startedAt)) [cleared, kept] = [seen, 0]
    kept += toolAnswerCharsIn(turn.messages)
    seen += toolUsesIn(turn.messages)
    previous = turn.startedAt
  }
  return jumps(startedAt) ? seen : cleared
}

/**
 * Asks the API to clear the answers of the `cleared` oldest tool uses of
 * `messages`, leaving the calls themselves and every text, so the Coach
 * still knows what it read and said, and can read again. It keeps at least
 * one, since a turn may start with none of its own.
 */
export const clearing = (
  messages: readonly BetaMessageParam[],
  cleared: number
): BetaContextManagementConfig => {
  const keep = Math.max(1, toolUsesIn(messages) - cleared)
  return {
    edits: [
      {
        type: 'clear_tool_uses_20250919',
        trigger: { type: 'tool_uses', value: keep },
        keep: { type: 'tool_uses', value: keep },
      },
    ],
  }
}
