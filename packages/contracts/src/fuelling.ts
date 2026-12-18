import { z } from 'zod'

/**
 * One step of fuelling, for a Race Week's Fuelling Checklist or a long
 * Workout, by its code, such as `carbohydrate-during`, and its numbers; the
 * phone words it and skips one it has no words for. `practisedOnly` on
 * carbohydrate means up to what the Athlete has practised in training, and
 * `toThirst` on drinking means to thirst, never a volume to force down.
 */
export const FuellingStep = z.object({
  code: z.string().min(1).max(64),
  /** `days-before`, `evening-before`, `morning`, `before`, `during` or `after`. */
  when: z.string().min(1).max(64),
  params: z.record(z.string().max(64), z.number()),
})

export type FuellingStep = z.infer<typeof FuellingStep>
