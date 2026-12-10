import { CoachEvent } from '@repo/contracts'

/**
 * The Coach's events in what has streamed so far, each the `data` of a
 * server-sent event, and what is left of an event not yet complete. An event
 * this build does not know is skipped, so a newer API never stops the answer.
 */
export const readEvents = (
  streamed: string
): { readonly events: CoachEvent[]; readonly rest: string } => {
  const blocks = streamed.replaceAll('\r\n', '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  const events = blocks.flatMap((block) => {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trimStart())
      .join('\n')
    if (data === '') return []
    try {
      const parsed = CoachEvent.safeParse(JSON.parse(data))
      return parsed.success ? [parsed.data] : []
    } catch {
      return []
    }
  })
  return { events, rest }
}
