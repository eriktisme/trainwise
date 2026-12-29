import { useEffect } from 'react'

let unsaved = false

/** Whether the page may be left: always, unless it holds something not sent and the operator wants to keep it. */
export const mayLeave = (): boolean => {
  if (!unsaved) return true
  // Asked once: leaving can move the browser more than once.
  unsaved = !window.confirm(
    'Your reply is not sent, and leaving this page deletes it. Leave anyway?'
  )
  return !unsaved
}

/** Asks before the page is left while `holds`. What is written is never put in the browser's storage, since it may name health data. */
export const useUnsaved = (holds: boolean): void => {
  useEffect(() => {
    if (!holds) return undefined
    unsaved = true
    // Loading another page or closing the tab, where only the browser may ask.
    const unload = (event: BeforeUnloadEvent) => {
      if (unsaved) event.preventDefault()
    }
    // The console's own links, and Back between its pages.
    const navigate = (event: NavigateEvent) => {
      const { destination, cancelable } = event
      if (!cancelable || !destination.sameDocument) return
      if (new URL(destination.url).pathname === window.location.pathname) return
      if (!mayLeave()) event.preventDefault()
    }
    const { navigation } = window as { readonly navigation?: Navigation }
    window.addEventListener('beforeunload', unload)
    navigation?.addEventListener('navigate', navigate)
    return () => {
      unsaved = false
      window.removeEventListener('beforeunload', unload)
      navigation?.removeEventListener('navigate', navigate)
    }
  }, [holds])
}
