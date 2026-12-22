import { AuditFilter } from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import { Input } from '@repo/ui/components/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@repo/ui/components/native-select'
import type { ReactNode } from 'react'

import { AuditTable } from '../../audit/audit-table'
import { ACTION_WORDS } from '../../audit/words'
import { backend } from '../../backend'
import { operator } from '../../operator'
import { TopBar } from '../top-bar'

type Search = Readonly<Record<string, string | string[] | undefined>>

// A form sends every field, so an empty one means no filter.
const filterOf = (search: Search): AuditFilter => {
  const given = Object.fromEntries(
    Object.entries(search).filter(([, value]) => value !== '')
  )
  const parsed = AuditFilter.safeParse({
    ...given,
    before: given.before === undefined ? undefined : Number(given.before),
  })
  return parsed.data ?? {}
}

const olderHref = (filter: AuditFilter, before: number): string => {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ ...filter, before }))
    if (value !== undefined) query.set(name, String(value))
  return `/audit?${query}`
}

const Field = ({
  id,
  label,
  children,
}: {
  readonly id: string
  readonly label: string
  readonly children: ReactNode
}) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-sm font-medium">
      {label}
    </label>
    {children}
  </div>
)

const Page = async ({
  searchParams,
}: {
  readonly searchParams: Promise<Search>
}) => {
  const filter = filterOf(await searchParams)
  const { lines, older, operators } = await backend().auditLog(
    await operator(),
    filter
  )
  // `before` only turns the page.
  const filtered = Object.entries(filter).some(
    ([name, value]) => name !== 'before' && value !== undefined
  )
  return (
    <>
      <TopBar current="/audit" />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-xl font-semibold">Audit log</h1>
        <form
          action="/audit"
          className="mt-6 flex flex-wrap items-end gap-4"
          aria-label="Filter the audit log"
        >
          <Field id="operator" label="Operator">
            <NativeSelect
              id="operator"
              name="operator"
              defaultValue={filter.operator ?? ''}
              className="w-60"
            >
              <NativeSelectOption value="">Everyone</NativeSelectOption>
              {operators.map((email) => (
                <NativeSelectOption key={email} value={email}>
                  {email}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field id="action" label="Action">
            <NativeSelect
              id="action"
              name="action"
              defaultValue={filter.action ?? ''}
              className="w-52"
            >
              <NativeSelectOption value="">Every action</NativeSelectOption>
              {Object.entries(ACTION_WORDS).map(([action, words]) => (
                <NativeSelectOption key={action} value={action}>
                  {words}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field id="from" label="From (UTC)">
            <Input
              id="from"
              name="from"
              type="date"
              defaultValue={filter.from}
              className="w-40"
            />
          </Field>
          <Field id="until" label="Until (UTC)">
            <Input
              id="until"
              name="until"
              type="date"
              defaultValue={filter.until}
              className="w-40"
            />
          </Field>
          <Button type="submit" variant="outline">
            Filter
          </Button>
          {filtered && (
            <Button asChild variant="ghost">
              <a href="/audit">Clear</a>
            </Button>
          )}
        </form>
        <div className="mt-6">
          {lines.length === 0 ? (
            <p className="text-sm text-muted">
              {filtered
                ? 'No line matches this filter.'
                : 'No one has looked at an Athlete yet.'}
            </p>
          ) : (
            <AuditTable lines={lines} everyone />
          )}
        </div>
        {older !== null && (
          <Button asChild variant="outline" className="mt-6">
            <a href={olderHref(filter, older)}>Older lines</a>
          </Button>
        )}
      </main>
    </>
  )
}

export default Page
