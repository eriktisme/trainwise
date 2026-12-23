import { z } from 'zod'

const Day = z.iso.date()
const Text = z.string().trim().min(1)
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)

/** An app screenshot or photo beside the MDX file, which the share image is made from. */
const Page = {
  title: Text,
  description: Text,
  /** The day it was published. */
  date: Day,
  status: z.enum(['draft', 'published']),
  screenshot: Text,
}

const Forecast = z.union([
  z.strictObject({ range: Text, sure: Text }),
  z.strictObject({ notYet: Text }),
])
export type Forecast = z.infer<typeof Forecast>

/** One day of a Week's figure: how hard it is, from 0 for rest to 5, or a Workout that was missed. */
const FigureDay = z.union([z.number().int().min(0).max(5), z.literal('missed')])
export type FigureDay = z.infer<typeof FigureDay>

export const ArticleMeta = z.strictObject({
  ...Page,
  figure: z.array(FigureDay).length(7),
})
export type ArticleMeta = z.infer<typeof ArticleMeta>

export const EntryMeta = z.strictObject({
  ...Page,
  /** The Monday the week starts on. */
  week: Day,
  trained: Text,
  planned: Text,
  /** As the app showed each on the entry's date, by the race's key in season.yaml. */
  forecasts: z.record(Slug, Forecast),
})
export type EntryMeta = z.infer<typeof EntryMeta>

export const Season = z.strictObject({
  title: Text,
  description: Text,
  screenshot: Text,
  /** The Monday the Season Plan starts on. */
  starts: Day,
  phases: z
    .array(
      z.strictObject({
        name: z.enum([
          'Base',
          'Build',
          'Peak',
          'Taper',
          'Recovery',
          'Time off',
        ]),
        weeks: z.number().int().positive(),
      })
    )
    .min(1),
  races: z
    .array(
      z.strictObject({
        key: Slug,
        name: Text,
        date: Day,
        result: z.strictObject({ time: Text, note: Text }).optional(),
      })
    )
    .min(1),
})
export type Season = z.infer<typeof Season>
