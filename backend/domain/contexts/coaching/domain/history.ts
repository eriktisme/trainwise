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

// A turn starts at a message from the Athlete, never at one only answering tool calls.
const startsTurn = (message: BetaMessageParam) =>
  message.role === 'user' &&
  (typeof message.content === 'string' ||
    message.content.some((block) => block.type !== 'tool_result'))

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
 * How many of the Conversation's oldest tool uses to clear for the turn
 * about to start. The tool answers kept grow until they pass
 * `KEPT_TOOL_CHARS`; then every one before this turn is cleared at once.
 * Each turn's count depends only on the turns before it, so a turn clears
 * what the last one did until the next jump, and the prompt cache holds in
 * between.
 */
export const clearedToolUses = (history: readonly BetaMessageParam[]) => {
  const turns: BetaMessageParam[][] = []
  for (const message of history)
    if (startsTurn(message) || turns.length === 0) turns.push([message])
    else turns.at(-1)?.push(message)
  let cleared = 0
  let seen = 0
  let kept = 0
  for (const turn of turns) {
    if (kept > KEPT_TOOL_CHARS) [cleared, kept] = [seen, 0]
    kept += toolAnswerCharsIn(turn)
    seen += toolUsesIn(turn)
  }
  return kept > KEPT_TOOL_CHARS ? seen : cleared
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
