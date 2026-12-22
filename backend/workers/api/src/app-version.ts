// Digits and dots only, and few of them, so nothing about a person or a phone fits in it.
const APP_VERSION = /^\d{1,4}(\.\d{1,4}){2}\+\d{1,9}(\.\d{1,4}){0,2}$/

/** The app's version as the log may keep it, or undefined for one missing or malformed. */
export const appVersionOf = (sent: string | undefined): string | undefined =>
  sent !== undefined && APP_VERSION.test(sent) ? sent : undefined
