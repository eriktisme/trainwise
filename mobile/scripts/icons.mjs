/*
 * Draws the app icon and splash mark, three folded chevrons climbing upwards,
 * and writes each as an SVG and a PNG in assets/. Run `pnpm icons` after a change.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

import { Resvg } from '@resvg/resvg-js'

const ASSETS = join(import.meta.dirname, '..', 'assets')
const SIZE = 1024

// Each chevron is two parallelograms meeting at x=50; `a` is its top.
const chevron = (a, left, right) =>
  [
    `<polygon points="22,${a + 16} 50,${a} 50,${a + 11} 22,${a + 27}" ${left}/>`,
    `<polygon points="50,${a} 78,${a + 16} 78,${a + 27} 50,${a + 11}" ${right}/>`,
  ].join('')

const FAINTEST = 0.7

const mix = (colour, under, amount) => {
  const channels = (hex) =>
    [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  const [a, b] = [channels(colour), channels(under)]
  return `#${a
    .map((c, i) =>
      Math.round(c * amount + b[i] * (1 - amount))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

/*
 * Tones run from the brightest, [0], to the faintest, [2]. The last half is
 * the faintest tone at 70%, mixed into the colour beneath it, because Expo's
 * image resize darkens a half-transparent pixel, as it did on the splash.
 * Android's monochrome icon is only a shape, so there it keeps the transparency.
 */
const mark = ([t1, t2, t3], under) => {
  const fill = (colour) => `fill="${colour}"`
  const faintest = under
    ? fill(mix(t3, under, FAINTEST))
    : `${fill(t3)} fill-opacity="${FAINTEST}"`
  return (
    chevron(20, fill(t1), fill(t2)) +
    chevron(39, fill(t2), fill(t3)) +
    chevron(58, fill(t3), faintest)
  )
}

/*
 * The chevrons span y 20 to 85, so they sit 2.5 below the middle; the shift
 * centres them. `scale` shrinks the mark about the centre, for Android's
 * adaptive icon, whose mask crops the outer third.
 */
const svg = ({ tones, background, under = background, scale = 1 }) => {
  const shift = 50 - 50 * scale
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${SIZE}" height="${SIZE}">`,
    background ? `<rect width="100" height="100" fill="${background}"/>` : '',
    `<g transform="translate(${shift} ${shift - 2.5 * scale}) scale(${scale})">${mark(tones, under)}</g>`,
    '</svg>',
  ].join('')
}

const LIGHT = ['#ffffff', '#c7d7fe', '#93b4fd']
const DARK = ['#8ab0ff', '#5b85e8', '#3d63c4']
const TINTED = ['#ffffff', '#b3b3b3', '#808080']
const SPLASH_LIGHT = ['#1d4ed8', '#3b6ef0', '#7ea2f7']

// `under` is the colour beneath a mark drawn with no background of its own.
const ICONS = {
  icon: { tones: LIGHT, background: '#1d4ed8' },
  'icon-dark': { tones: DARK, background: '#0f0f11' },
  // Expo flattens a tinted icon onto white, which would erase the white chevron; Apple's template is black.
  'icon-tinted': { tones: TINTED, background: '#000000' },
  'adaptive-icon': { tones: LIGHT, under: '#1d4ed8', scale: 0.72 },
  'adaptive-icon-monochrome': { tones: TINTED, scale: 0.72 },
  // On the page colour, the plugin's backgroundColor, so Expo's resize meets no transparent edge to darken.
  splash: { tones: SPLASH_LIGHT, background: '#ffffff' },
  'splash-dark': { tones: DARK, background: '#0f0f11' },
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

for (const [name, options] of Object.entries(ICONS)) {
  const source = svg(options)
  writeFileSync(join(ASSETS, `${name}.svg`), `${source}\n`)
  const image = new Resvg(source, {
    fitTo: { mode: 'width', value: SIZE },
  }).render()
  writeFileSync(
    join(ASSETS, `${name}.png`),
    options.background ? opaquePng(image) : image.asPng()
  )
}
