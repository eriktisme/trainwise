/**
 * Reads the Quiet tokens out of `quiet.css` as text, so this book and its
 * specs follow the one file that holds real colours rather than a copy of it.
 * Pure: the caller supplies the CSS, from `node:fs` in a spec or `?raw` in the book.
 */

export type Theme = 'light' | 'dark'

export const themes: readonly Theme[] = ['light', 'dark']

/** A theme's colours by name, `background` for `--color-background`. */
export type Colours = Readonly<Record<string, string>>

/** The declarations inside the first block that `opener` starts, or '' when there is none. */
const blockAfter = (css: string, opener: string): string => {
  const start = css.indexOf(opener)
  if (start === -1) return ''
  const open = css.indexOf('{', start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    if (css[index] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(open + 1, index)
    }
  }
  return ''
}

const declarations = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(
      ([, name = '', value = '']) => [name, value.trim()]
    )
  )

/** Both themes' colours. */
export const parseColours = (css: string): Record<Theme, Colours> => {
  const read = (theme: Theme): Colours =>
    Object.fromEntries(
      Object.entries(declarations(blockAfter(css, `@variant ${theme} {`)))
        .filter(([name]) => name.startsWith('--color-'))
        .map(([name, value]) => [name.slice('--color-'.length), value])
    )
  return { light: read('light'), dark: read('dark') }
}

export interface TextStep {
  readonly name: string
  readonly size: string
  readonly lineHeight: string
}

export interface Scale {
  readonly font: string
  readonly text: readonly TextStep[]
  readonly spacing: string
  readonly radius: readonly { readonly name: string; readonly value: string }[]
}

/** The type, spacing and corner scales from the `@theme` block. */
export const parseScale = (css: string): Scale => {
  const theme = declarations(blockAfter(css, '@theme {'))
  const named = (prefix: string) =>
    Object.entries(theme)
      .filter(
        ([name, value]) =>
          name.startsWith(prefix) &&
          !name.endsWith('--line-height') &&
          value !== 'initial'
      )
      .map(([name, value]) => ({ name: name.slice(prefix.length), value }))
  return {
    font: theme['--font-sans'] ?? '',
    text: named('--text-').map(({ name, value }) => ({
      name,
      size: value,
      lineHeight: theme[`--text-${name}--line-height`] ?? '',
    })),
    spacing: theme['--spacing'] ?? '',
    radius: named('--radius-'),
  }
}
