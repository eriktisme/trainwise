/*
 * Renders the app icon and splash from the Intervals SVGs in @repo/brand,
 * which hold the mark, into the PNGs app.config.ts points at. Run `pnpm icons`
 * after a change there.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

import { Resvg } from '@resvg/resvg-js'

const ASSETS = join(import.meta.dirname, '..', 'assets')
const SIZE = 1024

// Each PNG and the brand file it comes from; `opaque` ones fill the square, the adaptive ones sit on Android's backgroundColor.
const ICONS = {
  icon: { from: 'app-icon', opaque: true },
  'icon-dark': { from: 'app-icon-dark', opaque: true },
  'icon-tinted': { from: 'app-icon-tinted', opaque: true },
  'adaptive-icon': { from: 'adaptive-icon', opaque: false },
  'adaptive-icon-monochrome': {
    from: 'adaptive-icon-monochrome',
    opaque: false,
  },
  splash: { from: 'splash', opaque: true },
  'splash-dark': { from: 'splash-dark', opaque: true },
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

// The App Store refuses an icon with an alpha channel, and resvg always writes one.
const opaquePng = ({ width, height, pixels }) => {
  const rows = Buffer.alloc(height * (1 + width * 3))
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      pixels.copy(
        rows,
        y * (1 + width * 3) + 1 + x * 3,
        (y * width + x) * 4,
        (y * width + x) * 4 + 3
      )
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const [name, { from, opaque }] of Object.entries(ICONS)) {
  const source = readFileSync(
    fileURLToPath(import.meta.resolve(`@repo/brand/logo/${from}.svg`)),
    'utf8'
  )
  const image = new Resvg(source, {
    fitTo: { mode: 'width', value: SIZE },
  }).render()
  writeFileSync(
    join(ASSETS, `${name}.png`),
    opaque ? opaquePng(image) : image.asPng()
  )
}
