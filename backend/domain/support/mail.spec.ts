import { describe, expect, it } from 'vitest'

import { MOST_TEXT, readMail } from './mail'

const PASSED = 'Authentication-Results: mx.cloudflare.net; spf=pass; dmarc=pass'

const read = (
  headers: readonly string[],
  body = 'Hello',
  envelope = 'runner@example.com'
) => readMail([...headers, '', body].join('\r\n'), envelope)

describe('reading an email', () => {
  it('keeps the text of an HTML email, with no markup, picture, script or character that hides', async () => {
    const mail = await read(
      ['From: Runner <Runner@Example.com>', 'Content-Type: text/html'],
      '<style>p{color:red}</style><script>steal()</script><p>My watch &amp;\u202e phone</p><img src="https://example.com/seen.png"><p>stopped</p>'
    )

    expect(mail.body).toBe('My watch & phone\n\nstopped')
    expect(mail.sender).toBe('runner@example.com')
  })

  it.each([
    [
      'another character set',
      ['Content-Type: text/plain; charset=iso-8859-1'],
      'caf\u00e9',
    ],
    [
      'base64',
      [
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64',
      ],
      Buffer.from('caf\u00e9').toString('base64'),
    ],
  ])('reads %s', async (_name, headers, body) => {
    const raw = ['From: a@example.com', ...headers, '', body].join('\r\n')
    const { buffer } = Uint8Array.from(Buffer.from(raw, 'latin1'))

    expect((await readMail(buffer, 'a@example.com')).body).toBe('caf\u00e9')
  })

  it('reads an email with nothing in it', async () => {
    expect(await readMail('', '')).toMatchObject({
      sender: null,
      subject: '',
      body: '',
      automatic: true,
      confirmed: false,
    })
  })

  it('names itself, and what it answers, only by an ID email allows', async () => {
    const mail = await read([
      'From: a@example.com',
      `Message-ID: <${'\u{1f3c3}'.repeat(400)}@example.com>`,
      'References: <first@example.com> <caf\u00e9@example.com>',
    ])

    expect(mail.messageId).toBeNull()
    expect(mail.references).toEqual(['<first@example.com>'])
  })

  it('counts the files that came with it, and keeps none of them', async () => {
    const mail = await read(
      ['From: a@example.com', 'Content-Type: multipart/mixed; boundary=b'],
      '--b\r\n\r\nSee this\r\n--b\r\nContent-Type: image/png; name=scan.png\r\nContent-Disposition: attachment\r\n\r\nPIXELS\r\n--b--'
    )

    expect(mail).toMatchObject({ body: 'See this', attachments: 1 })
    expect(JSON.stringify(mail)).not.toContain('PIXELS')
  })

  it('cuts a very long email, and says so', async () => {
    const mail = await read(['From: a@example.com'], 'word '.repeat(MOST_TEXT))

    expect(mail.body).toHaveLength(MOST_TEXT)
    expect(mail.cut).toBe(true)
  })
})

describe('whether the domain of the address confirmed the email', () => {
  const FROM = 'From: a@example.com'

  it.each([
    ['confirmed', [`${PASSED} header.from=example.com`, FROM], true],
    [
      'confirmed for another domain',
      [`${PASSED} header.from=example.org`, FROM],
      false,
    ],
    ['not checked', [FROM], false],
    ['failed', [PASSED.replace('dmarc=pass', 'dmarc=fail'), FROM], false],
    [
      'said by another server',
      [PASSED.replace('mx.cloudflare.net', 'mx.example.net'), FROM],
      false,
    ],
    [
      'said only below the first result',
      ['Authentication-Results: mx.cloudflare.net; dmarc=none', PASSED, FROM],
      false,
    ],
    [
      'said in a comment',
      [
        'Authentication-Results: mx.cloudflare.net; spf=pass (a; dmarc=pass)',
        FROM,
      ],
      false,
    ],
    ['two senders', [PASSED, FROM, 'From: b@example.com'], false],
  ])('%s', async (_name, headers, confirmed) => {
    expect((await read(headers)).confirmed).toBe(confirmed)
  })
})

describe('whether a machine wrote it', () => {
  const FROM = 'From: a@example.com'

  it.each([
    ['a person', [FROM, 'Auto-Submitted: no'], 'a@example.com', false],
    [
      'an out-of-office reply',
      [FROM, 'Auto-Submitted: auto-replied'],
      'a@example.com',
      true,
    ],
    ['a bounce', [FROM], '<>', true],
    [
      'a newsletter',
      [FROM, 'List-Unsubscribe: <https://example.com>'],
      'a@example.com',
      true,
    ],
  ])('%s', async (_name, headers, envelope, automatic) => {
    expect((await read(headers, 'Hello', envelope)).automatic).toBe(automatic)
  })
})
