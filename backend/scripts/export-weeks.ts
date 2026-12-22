import { parseArgs } from 'node:util'

import { DEPLOYED_API_URL, exportWeeks } from './export-file'

const USAGE = `Usage: TRAINWISE_EXPORT_TOKEN=... pnpm --filter backend export:weeks --from <YYYY-MM-DD> --to <YYYY-MM-DD> --out <path>
Writes the Export of the Weeks holding --from to --to, outside any git repository or in an ignored folder.
TRAINWISE_API_URL names another API, such as the local one; the default is ${DEPLOYED_API_URL}.`

const fail = (why: string): never => {
  process.stderr.write(`${why}\n${USAGE}\n`)
  process.exit(1)
}

const { values } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    out: { type: 'string' },
  },
})

const DAY = /^\d{4}-\d{2}-\d{2}$/
const token = process.env.TRAINWISE_EXPORT_TOKEN
if (token === undefined || token === '')
  fail('Set TRAINWISE_EXPORT_TOKEN, such as with op run.')
if (values.from === undefined || !DAY.test(values.from))
  fail('Give --from as YYYY-MM-DD.')
if (values.to === undefined || !DAY.test(values.to))
  fail('Give --to as YYYY-MM-DD.')
if (values.out === undefined) fail('Give --out, the file to write.')

const exported = await exportWeeks({
  apiUrl: process.env.TRAINWISE_API_URL || DEPLOYED_API_URL,
  token: token as string,
  from: values.from as string,
  to: values.to as string,
  out: values.out as string,
})
if (!exported.ok) fail(exported.why)
else
  process.stdout.write(
    `Wrote ${exported.weeks} judged Weeks to ${exported.path}\n`
  )
