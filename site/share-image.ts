import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { Resvg } from '@resvg/resvg-js'
import { createElement as h } from 'react'
import satori from 'satori'

const require = createRequire(import.meta.url)
const CACHE = join(import.meta.dirname, 'node_modules/.cache/share-images')
const SIZE = { width: 1200, height: 630 }

const font = (weight: 500 | 700) => ({
  name: 'Inter',
  weight,
  style: 'normal' as const,
  data: readFileSync(
    require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`)
  ),
})

const dataUri = (type: string, bytes: Buffer): string =>
  `data:image/${type};base64,${bytes.toString('base64')}`

// Quiet's light theme, since an image cannot follow the reader's own.
const [BACKGROUND, SURFACE, BORDER, FOREGROUND, MUTED] = [
  '#ffffff',
  '#f4f4f5',
  '#e4e4e7',
  '#18181b',
  '#5f5f67',
]

const picture = (title: string, kicker: string, screenshot: Buffer) =>
  h(
    'div',
    {
      style: {
        ...SIZE,
        display: 'flex',
        background: BACKGROUND,
        color: FOREGROUND,
        fontFamily: 'Inter',
      },
    },
    h(
      'div',
      {
        style: {
          width: 740,
          padding: 64,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        },
      },
      h('img', {
        width: 238,
        height: 40,
        src: dataUri(
          'svg+xml',
          readFileSync(require.resolve('@repo/brand/logo/lockup.svg'))
        ),
      }),
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
        h(
          'div',
          { style: { fontSize: 28, fontWeight: 500, color: MUTED } },
          kicker
        ),
        h(
          'div',
          {
            style: {
              fontSize: title.length > 60 ? 52 : 62,
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.025em',
            },
          },
          title
        )
      )
    ),
    h(
      'div',
      {
        style: {
          width: 460,
          height: SIZE.height,
          display: 'flex',
          justifyContent: 'center',
          paddingTop: 64,
          overflow: 'hidden',
          background: SURFACE,
        },
      },
      // Phone-shaped, and cut off by the image's foot, so its top reads at a link preview's size.
      h('img', {
        width: 340,
        src: dataUri('png', screenshot),
        style: { borderRadius: 32, border: `2px solid ${BORDER}` },
      })
    )
  )

/** The path of a 1200 by 630 PNG with the page's message in it, made once for each title and screenshot. */
export const shareImage = async (
  slug: string,
  title: string,
  kicker: string,
  screenshotPath: string
): Promise<string> => {
  const screenshot = readFileSync(screenshotPath)
  const key = createHash('sha256')
    .update(readFileSync(import.meta.filename))
    .update(JSON.stringify([title, kicker]))
    .update(screenshot)
    .digest('hex')
    .slice(0, 12)
  const path = join(CACHE, `${slug}-${key}.png`)
  if (existsSync(path)) return path
  const svg = await satori(picture(title, kicker, screenshot), {
    ...SIZE,
    fonts: [font(500), font(700)],
  })
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(path, new Resvg(svg).render().asPng())
  return path
}
