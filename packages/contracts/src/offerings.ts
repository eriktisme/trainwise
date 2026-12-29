import { z } from 'zod'

/** What the paywall sells, by RevenueCat's name for it: `waitlist` is the first year offer, for an Athlete who joined the waitlist before launch. */
export const Offering = z.enum(['default', 'waitlist'])

export type Offering = z.infer<typeof Offering>

/** What `GET /v1/offering` answers, asked when the paywall opens. */
export const OfferingAnswer = z.object({
  offering: Offering,
  /** The App Store's code for the first year offer, only with `waitlist`; absent until there is one. */
  offerCode: z.string().optional(),
  /** They joined the waitlist but get `default`, since they had a trial or a subscription before and the code is for new subscribers only. */
  missedWaitlistOffer: z.boolean().default(false),
})

export type OfferingAnswer = z.infer<typeof OfferingAnswer>
