import type { ConsoleReason } from '@repo/contracts'

import { formatDay } from '../../../../../audit/time'

const DAY = /^\d{4}-\d\d-\d\d$/

/** One of the engine's own words as a person reads it, such as `Go easier` for `go-easier`, or a day. */
export const wordsOf = (engineWord: string): string => {
  if (DAY.test(engineWord)) return formatDay(engineWord)
  const words = engineWord.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const valueOf = (value: string | number): string =>
  typeof value === 'number'
    ? String(Math.round(value * 100) / 100)
    : DAY.test(value)
      ? formatDay(value)
      : value.replaceAll('-', ' ')

/** A reason with the values it carries, under the engine's own names, so a new one needs no words here. */
export const reasonWords = ({ code, params }: ConsoleReason): string => {
  const values = Object.entries(params).map(
    ([name, value]) =>
      `${name.replaceAll(/[A-Z]/g, (capital) => ` ${capital.toLowerCase()}`)}: ${valueOf(value)}`
  )
  return values.length === 0
    ? wordsOf(code)
    : `${wordsOf(code)} (${values.join(', ')})`
}

/** Such as `14:05`. */
export const countdown = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
