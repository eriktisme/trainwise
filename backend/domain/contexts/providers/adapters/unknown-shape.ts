import type { z } from 'zod'

const pathOf = (path: readonly PropertyKey[]): string =>
  path.length === 0
    ? '(root)'
    : path
        // An index says which item failed, which matters less than which field, and would list one path per item.
        .map((key) =>
          typeof key === 'number' ? '*' : typeof key === 'string' ? key : '?'
        )
        .join('.')

/**
 * Thrown when a Provider answers in a shape the adapter cannot read. Its
 * code names the answer and its fields name where the answer broke, so a
 * log line says why without a single value from the answer.
 */
export class UnknownShape extends Error {
  override readonly name = 'UnknownShape'
  readonly fields: readonly string[]

  constructor(
    /** Which answer, such as `intervals.activity`. */
    readonly code: string,
    error: z.ZodError
  ) {
    super(code)
    this.fields = [...new Set(error.issues.map(({ path }) => pathOf(path)))]
  }
}
