import { createHash } from 'node:crypto'

import PostalMime, { addressParser, type Email } from 'postal-mime'

/** One email as TrainWise keeps it: plain text alone, with no HTML, picture or file. */
export interface Mail {
  /** The address in From, in lower case; null when none could be read. */
  readonly sender: string | null
  readonly name: string
  /** Whether the domain of that address confirmed the email, by DMARC. */
  readonly confirmed: boolean
  /** Whether a machine wrote it, such as an out-of-office reply, a bounce or a newsletter. */
  readonly automatic: boolean
  readonly messageId: string | null
  /** The Message-IDs it answers, the nearest last. */
  readonly references: readonly string[]
  readonly subject: string
  readonly body: string
  readonly cut: boolean
  readonly attachments: number
  /** The same for the same email delivered twice. */
  readonly fingerprint: string
}

/** The largest email read, its attachments included; a larger one is refused, which its sender's mail server tells them. */
export const MOST_BYTES = 10 * 1024 * 1024
/** The most characters of text kept, about 3,000 words. */
export const MOST_TEXT = 20_000
const MOST_HTML = 500_000
const MOST_LINE = 300
// The longest address and the longest line email allows.
const MOST_ADDRESS = 320
const MOST_MESSAGE_ID = 998
const MOST_REFERENCES = 50

const LIMITS = {
  maxNestingDepth: 50,
  maxHeadersSize: 256 * 1024,
  maxPartCount: 1000,
  // An email attached to this one is a file like any other.
  forceRfc822Attachments: true,
} as const

// Characters that show nothing, or turn text around, but for line breaks, tabs and what joins an emoji or a letter to the next.
const HIDDEN = /(?![\n\t\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}]/gu

// Cut first, since a cut may leave half a character, which HIDDEN takes out.
const cutTo = (text: string, most: number): string =>
  text.slice(0, most).replace(HIDDEN, '')

const readable = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(HIDDEN, '')
    .replace(/[^\S\n]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const line = (text: string | undefined): string =>
  cutTo(readable(text ?? '').replace(/\s+/g, ' '), MOST_LINE)

/** postal-mime turns HTML into text only beside a text part, so it is given an empty one. */
const textOfHtml = async (html: string): Promise<string> => {
  const encoded = Buffer.from(html.slice(0, MOST_HTML)).toString('base64')
  const { text } = await PostalMime.parse(
    [
      'Content-Type: multipart/mixed; boundary=part',
      '',
      '--part',
      'Content-Type: text/plain',
      '',
      '',
      '--part',
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      encoded,
      '--part--',
    ].join('\r\n')
  )
  return text ?? ''
}

const valuesOf = (email: Email, header: string): string[] =>
  email.headers.filter(({ key }) => key === header).map(({ value }) => value)

/**
 * Whether Cloudflare found the email to pass DMARC for the address shown.
 * Only the first Authentication-Results field is Cloudflare's own; any later one came with the email.
 */
const isConfirmed = (email: Email, sender: string | null): boolean => {
  const from = valuesOf(email, 'from')
  if (sender === null || from.length !== 1) return false
  if (addressParser(from[0] ?? '', { flatten: true }).length !== 1) return false
  const [server = '', ...results] = (
    valuesOf(email, 'authentication-results')[0] ?? ''
  )
    .replace(/"[^"]*"|\([^()]*\)/g, '')
    .toLowerCase()
    .split(';')
    .map((part) => part.trim())
  if (server.split(/\s/)[0] !== 'mx.cloudflare.net') return false
  const dmarc = results.filter((result) => /^dmarc\s*=/.test(result))
  const domain = /\bheader\.from\s*=\s*([^\s;]+)/.exec(dmarc[0] ?? '')?.[1]
  return (
    dmarc.length === 1 &&
    /^dmarc\s*=\s*pass\b/.test(dmarc[0] ?? '') &&
    (domain === undefined || domain === sender.split('@').at(-1))
  )
}

const isAutomatic = (email: Email, envelopeFrom: string): boolean => {
  const has = (header: string, value: RegExp) =>
    valuesOf(email, header).some((found) => value.test(found.trim()))
  return (
    /^(<>)?$|^(mailer-daemon|postmaster)@/i.test(envelopeFrom.trim()) ||
    has('auto-submitted', /^(?!no\b)/i) ||
    has('precedence', /^(bulk|junk|list|auto_reply)\b/i) ||
    has('content-type', /^multipart\/report\b/i) ||
    ['x-autoreply', 'x-autorespond', 'list-id', 'list-unsubscribe'].some(
      (header) => has(header, /./)
    )
  )
}

const messageIds = (text: string | undefined): string[] =>
  // Email allows only these characters in one; an ID with any other names nothing here.
  (text?.match(/<[!-;=?-~]+>/g) ?? []).filter(
    (id) => id.length <= MOST_MESSAGE_ID
  )

/** Reads one raw email, whatever its encoding; it throws on one too broken or too deeply nested to read. */
export const readMail = async (
  raw: ArrayBuffer | string,
  envelopeFrom: string
): Promise<Mail> => {
  const email = await PostalMime.parse(raw, LIMITS)
  const address = email.from?.address?.trim().toLowerCase() ?? ''
  const sender =
    /^[^\s@]+@[^\s@]+$/.test(address) && address.length <= MOST_ADDRESS
      ? cutTo(address, MOST_ADDRESS)
      : null
  const written = readable(email.text ?? '')
  const body =
    written === '' && email.html !== undefined
      ? readable(await textOfHtml(email.html))
      : written
  const subject = line(email.subject)
  const messageId = messageIds(email.messageId)[0] ?? null
  return {
    sender,
    name: line(email.from?.name),
    confirmed: isConfirmed(email, sender),
    automatic: isAutomatic(email, envelopeFrom),
    messageId,
    references: [
      ...new Set([
        ...messageIds(email.references),
        ...messageIds(email.inReplyTo),
      ]),
    ].slice(-MOST_REFERENCES),
    subject,
    body: cutTo(body, MOST_TEXT),
    cut: body.length > MOST_TEXT || (email.html?.length ?? 0) > MOST_HTML,
    attachments: email.attachments.length,
    fingerprint: createHash('sha256')
      .update(JSON.stringify([sender, messageId, email.date, subject, body]))
      .digest('hex'),
  }
}
