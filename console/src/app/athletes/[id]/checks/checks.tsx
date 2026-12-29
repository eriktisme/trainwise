import type { AthleteChecks } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'

import { type ShownCheck, shownChecks } from './words'

const Evidence = ({ lines }: { readonly lines: readonly string[] }) => (
  <ul className="mt-2 flex flex-col gap-1 text-muted">
    {lines.map((line) => (
      <li key={line} className="text-pretty">
        {line}
      </li>
    ))}
  </ul>
)

const OpenCheck = ({ check }: { readonly check: ShownCheck }) => (
  <li className="p-4">
    <div className="flex items-center justify-between gap-4">
      <h3 className="font-medium">{check.question}</h3>
      {check.outcome === 'fail' ? (
        <Badge variant="destructive">Fail</Badge>
      ) : (
        <Badge variant="outline">Could not check</Badge>
      )}
    </div>
    <Evidence lines={check.evidence} />
    {check.fix !== null && (
      <p className="mt-3 text-pretty">
        <span className="font-medium">Suggested fix:</span> {check.fix}
      </p>
    )}
  </li>
)

/** What may be wrong with the Athlete's account: each check that did not pass, open, and those that did in one line. */
export const Checks = ({
  checks,
  runAgain,
  running,
}: {
  readonly checks: AthleteChecks
  readonly runAgain: () => void
  readonly running: boolean
}) => {
  const shown = shownChecks(checks)
  const open = shown.filter(({ outcome }) => outcome !== 'pass')
  const passing = shown.filter(({ outcome }) => outcome === 'pass')
  return (
    <section aria-labelledby="checks" className="max-w-2xl text-sm">
      <div className="flex items-center justify-between gap-4">
        <h2 id="checks" className="text-base font-semibold">
          Checks
        </h2>
        <Button
          variant="outline"
          size="sm"
          disabled={running}
          onClick={runAgain}
        >
          {running ? 'Running' : 'Run again'}
        </Button>
      </div>
      <div className="mt-3 divide-y divide-border rounded-xl border border-border">
        {open.length > 0 && (
          <ul className="divide-y divide-border">
            {open.map((check) => (
              <OpenCheck key={check.name} check={check} />
            ))}
          </ul>
        )}
        {passing.length > 0 && (
          <details className="p-4">
            <summary className="cursor-pointer">
              <span className="font-medium">{passing.length} pass:</span>{' '}
              {passing.map(({ name }) => name).join(', ')}
            </summary>
            <ul className="mt-4 flex flex-col gap-4">
              {passing.map((check) => (
                <li key={check.name}>
                  <h3 className="font-medium">{check.question}</h3>
                  <Evidence lines={check.evidence} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  )
}
