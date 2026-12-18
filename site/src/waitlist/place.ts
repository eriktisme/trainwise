/** Which of the page's two waitlist forms: the hero's, or the one at the foot. */
export type Place = 'hero' | 'foot'

export const formPlace = (value: unknown): Place =>
  value === 'foot' ? 'foot' : 'hero'
