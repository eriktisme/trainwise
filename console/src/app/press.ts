import {
  type MouseEvent,
  useCallback,
  useRef,
  useState,
  useTransition,
} from 'react'

/** A link whose press opens what it leads to, once however often it is pressed. `open` answers what went wrong, or null. */
export const usePress = (
  open: (stillHere: () => boolean) => Promise<string | null>
) => {
  const link = useRef<HTMLAnchorElement>(null)
  // A ref, since a second press can come before React renders the first.
  const pressed = useRef(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [opening, start] = useTransition()
  // False once the operator has moved on to another search or page.
  const stillHere = useCallback(() => link.current !== null, [])
  const onClick = (event: MouseEvent) => {
    // A new tab or window loads the page, which opens nothing by itself.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (pressed.current) return
    pressed.current = true
    setFailed(null)
    start(async () => {
      const wrong = await open(stillHere)
      pressed.current = false
      if (stillHere()) setFailed(wrong)
    })
  }
  return {
    opening,
    failed,
    link: { ref: link, onClick, 'aria-disabled': opening },
  }
}
