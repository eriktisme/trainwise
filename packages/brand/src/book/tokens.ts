import css from '../quiet.css?raw'
import { parseColours, parseScale } from '../lib/theme-css'

// Parsed from the same text the specs read, so the book cannot show a value quiet.css does not hold.
export const colours = parseColours(css)
export const scale = parseScale(css)
