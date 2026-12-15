import { createContext, type ReactNode, useContext, useRef } from 'react'
import {
  type HostInstance,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  TextInput,
  View,
} from 'react-native'

// Room left between a revealed group and the keyboard's top edge.
const GAP = 12
// Room kept for the status bar and the screen's top, so a group taller than what is left is not revealed.
const TOP_ROOM = 120
// After the system has scrolled the field itself into view.
const SETTLE_MS = 50

interface Rect {
  readonly y: number
  readonly height: number
}

const measure = (node: HostInstance): Promise<Rect> =>
  new Promise((resolve) => {
    node.measureInWindow((_x, y, _width, height) => resolve({ y, height }))
  })

interface Groups {
  /** Adds a group, and answers how to take it away again. */
  readonly add: (group: HostInstance) => () => void
  /** Scrolls the group around the focused field above the keyboard, once things settle. */
  readonly revealSoon: () => void
  /** Scrolls a part just opened under a control, such as a calendar, up into view, once things settle. */
  readonly showSoon: (part: HostInstance) => void
}

const GroupsContext = createContext<Groups | null>(null)

/** Gives the `AboveKeyboard` groups inside a screen its `groups`. */
export const AboveKeyboardScope = GroupsContext

/**
 * What a scrolling screen needs so an `AboveKeyboard` group in it stays in
 * view while the Athlete types: a ref for its scroll view, a scroll handler
 * that remembers the offset, and the groups to give `AboveKeyboardScope`.
 */
export const useAboveKeyboard = () => {
  const scrollView = useRef<ScrollViewInstance | null>(null)
  const offset = useRef(0)
  const members = useRef(new Set<HostInstance>())
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  const reveal = async () => {
    const focused = TextInput.State.currentlyFocusedInput()
    const keyboard = Keyboard.metrics()
    const scroll = scrollView.current
    if (focused == null || keyboard == null || scroll === null) return
    const field = await measure(focused)
    const rects = await Promise.all([...members.current].map(measure))
    const room = keyboard.screenY - TOP_ROOM
    // The largest group around the field that fits, so a warning under a row of fields shows too.
    const group = rects
      .filter(
        (rect) =>
          rect.y <= field.y && rect.y + rect.height >= field.y + field.height
      )
      .filter((rect) => rect.height + GAP <= room)
      .reduce<Rect | undefined>(
        (tallest, rect) =>
          tallest === undefined || rect.height > tallest.height
            ? rect
            : tallest,
        undefined
      )
    if (group === undefined) return
    const below = group.y + group.height + GAP - keyboard.screenY
    if (below > 0)
      scroll.scrollTo({ y: offset.current + below, animated: true })
  }

  const revealSoon = () => {
    if (pending.current !== null) clearTimeout(pending.current)
    pending.current = setTimeout(() => {
      pending.current = null
      void reveal()
    }, SETTLE_MS)
  }

  // Up only, as the part opened below what was tapped, and never past the
  // part's own top, so a part taller than the screen shows its start.
  const show = async (part: HostInstance) => {
    const scroll = scrollView.current
    if (scroll === null) return
    const [shown, room] = await Promise.all([measure(part), measure(scroll)])
    const below = shown.y + shown.height + GAP - (room.y + room.height)
    const above = shown.y - room.y - GAP
    const by = Math.min(below, above)
    if (by > 0) scroll.scrollTo({ y: offset.current + by, animated: true })
  }

  const groups: Groups = {
    showSoon: (part) => {
      setTimeout(() => void show(part), SETTLE_MS)
    },
    add: (group) => {
      members.current.add(group)
      return () => {
        members.current.delete(group)
      }
    },
    revealSoon,
  }

  return {
    groups,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y
    },
    scrollRef: (node: ScrollViewInstance | null) => {
      scrollView.current = node
      const shown = Keyboard.addListener('keyboardDidShow', revealSoon)
      return () => {
        shown.remove()
        scrollView.current = null
      }
    },
  }
}

/**
 * Keeps a field and what shows under it, such as how a time was read or a
 * problem, above the keyboard while one of its fields is focused, even as
 * those lines appear.
 */
export function AboveKeyboard({
  children,
  className,
}: {
  readonly children: ReactNode
  readonly className?: string
}) {
  const groups = useContext(GroupsContext)
  return (
    <View
      className={className}
      ref={(node) =>
        node === null || groups === null ? undefined : groups.add(node)
      }
      onLayout={() => groups?.revealSoon()}
    >
      {children}
    </View>
  )
}

/** Reveals the group around a field as it gains focus, for a field moved to while the keyboard stays up. */
export const useRevealOnFocus = (): (() => void) => {
  const groups = useContext(GroupsContext)
  return () => groups?.revealSoon()
}

/**
 * Scrolls a part that opens under a control, such as a calendar under a date,
 * into view as it opens or changes size, so what it shows first is on screen.
 */
export const useShowWhenOpened = (): ((part: HostInstance) => void) => {
  const groups = useContext(GroupsContext)
  return (part) => groups?.showSoon(part)
}
