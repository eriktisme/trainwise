import { Input } from '@repo/ui/components/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@repo/ui/components/native-select'
import { useId } from 'react'

import { REASON_FIELD, TICKET_FIELD } from './why'
import { REASON_WORDS } from './words'

/** Asks why, inside any form that looks at an Athlete or acts for one; `whyOf` reads the answer. It starts with nothing chosen, so the audit log never holds a reason nobody gave, except beside the ticket being answered. */
export const ReasonPicker = ({
  ticketRequired = false,
  answering,
}: {
  readonly ticketRequired?: boolean
  readonly answering?: number
}) => {
  const id = useId()
  return (
    <div className="flex flex-wrap gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-reason`} className="text-sm font-medium">
          Reason
        </label>
        <NativeSelect
          id={`${id}-reason`}
          name={REASON_FIELD}
          required
          defaultValue={answering === undefined ? '' : 'answering_ticket'}
          className="w-56"
        >
          <NativeSelectOption value="" disabled>
            Choose a reason
          </NativeSelectOption>
          {Object.entries(REASON_WORDS).map(([reason, words]) => (
            <NativeSelectOption key={reason} value={reason}>
              {words}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-ticket`} className="text-sm font-medium">
          Ticket number{' '}
          {!ticketRequired && (
            <span className="font-normal text-muted">optional</span>
          )}
        </label>
        <Input
          id={`${id}-ticket`}
          name={TICKET_FIELD}
          type="number"
          defaultValue={answering}
          required={ticketRequired}
          inputMode="numeric"
          min={1}
          max={2_147_483_647}
          step={1}
          className="w-40"
        />
      </div>
    </div>
  )
}
