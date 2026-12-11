import { parseArgs } from 'node:util'

import { ROSTER, syntheticAthlete, type SyntheticAthlete } from '../roster'
import { checkSeason, kept, renderScorecard } from './checks'
import { mondayOf } from './clock'
import { POLICIES, type PolicyName } from './policy'
import { renderSeason } from './report'
import { DEFAULT_STARTS_ON, fastForward } from './run'

const USAGE = `Usage: pnpm --filter backend sim:season <athlete> [--seed <seed>] [--weeks <weeks>] [--policy <policy>] [--starts-on <monday>]
Athletes: ${ROSTER.map(({ key }) => key).join(', ')}
Policies: ${Object.keys(POLICIES).join(', ')}`

const fail = (why: string): never => {
  process.stderr.write(`${why}\n${USAGE}\n`)
  process.exit(1)
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: 'string', default: '1' },
    weeks: { type: 'string', default: '24' },
    policy: { type: 'string', default: 'approve-all' },
    'starts-on': { type: 'string', default: DEFAULT_STARTS_ON },
  },
})

const key = positionals[0]
if (key === undefined || !ROSTER.some((each) => each.key === key))
  fail(`Name a Synthetic Athlete, not ${key ?? 'nobody'}.`)
const weeks = Number(values.weeks)
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 104)
  fail(`Weeks is a whole number from 1 to 104, not ${values.weeks}.`)
if (!(values.policy in POLICIES)) fail(`There is no policy ${values.policy}.`)
const startsOn = values['starts-on']
if (
  !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
  Number.isNaN(Date.parse(`${startsOn}T00:00:00Z`)) ||
  mondayOf(startsOn) !== startsOn
)
  fail(`A season starts on a Monday, as YYYY-MM-DD, not ${startsOn}.`)

const run = await fastForward(
  syntheticAthlete(key as SyntheticAthlete['key']),
  {
    seed: values.seed,
    weeks,
    startsOn,
    policy: POLICIES[values.policy as PolicyName],
  }
)
const scorecard = checkSeason(run)
process.stdout.write(renderSeason(run) + renderScorecard(scorecard))
// A broken rule fails the run, so a script or CI stops on it.
if (!kept(scorecard)) process.exitCode = 1
