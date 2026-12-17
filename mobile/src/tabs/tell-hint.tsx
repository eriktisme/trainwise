import { eq } from 'drizzle-orm'
import { useSyncExternalStore } from 'react'
import {
  Pressable,
  Text as NativeText,
  useWindowDimensions,
  View,
} from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { seenHints } from '@/db/schema'
import { Icon } from '@/ui/icon'

const HINT = 'tell'
const TABLES = [seenHints]

const POINTER = 12
// The bubble's inset from the screen's edges, as the bar's.
const INSET = 16

// Where the + is across the screen, measured as the bar lays it out, so the pointer aims at it at every text size.
let plusAt: number | undefined
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Notes where the middle of the + is across the screen, as the bar lays it out. */
export const placePlus = (x: number): void => {
  if (x === plusAt) return
  plusAt = x
  for (const listener of listeners) listener()
}

const readSeen = (db: Database) =>
  db.select().from(seenHints).where(eq(seenHints.hint, HINT)).get() !==
  undefined

/** Remembers on this phone that the Athlete found the +, so its hint never comes back. */
export const seeTellHint = (db: Database): void => {
  db.insert(seenHints).values({ hint: HINT }).onConflictDoNothing().run()
}

/**
 * Floats under everything Home's bar shows, once, pointing at the +, until
 * the + is tapped or the hint is closed; it lies over the content rather
 * than pushing it. It goes last in the bar's `below`, which it adds no
 * height to.
 */
export function TellHint() {
  const db = useDatabase()
  const { width } = useWindowDimensions()
  const plus = useSyncExternalStore(subscribe, () => plusAt)
  if (useLiveQuery(readSeen, TABLES)) return null
  return (
    <View pointerEvents="box-none" className="h-0 overflow-visible">
      <View
        pointerEvents="box-none"
        style={{ top: POINTER / 2 + 2, left: INSET, right: INSET }}
        className="absolute items-end"
      >
        <View
          testID="tell-hint"
          className="max-w-80 flex-row items-center rounded-[14px] bg-foreground py-1 pl-3.5"
        >
          {/* A square turned on its corner, its top half showing above the bubble, aimed at the +. */}
          <View
            style={{
              width: POINTER,
              height: POINTER,
              top: -POINTER / 2,
              // Until the + is measured, under the + of a bar at the standard text size.
              right: width - INSET - (plus ?? width - 146) - POINTER / 2,
              transform: [{ rotate: '45deg' }],
            }}
            className="absolute bg-foreground"
          />
          <NativeText className="shrink py-2 font-sans text-sm text-background">
            Hurt, away or a new race? Tell TrainWise here.
          </NativeText>
          <Pressable
            testID="close-tell-hint"
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => seeTellHint(db)}
            className="size-11 items-center justify-center active:opacity-70"
          >
            <Icon name="cross" size={16} colorClassName="accent-background" />
          </Pressable>
        </View>
      </View>
    </View>
  )
}
