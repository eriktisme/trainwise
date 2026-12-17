import { eq } from 'drizzle-orm'
import { Pressable, Text as NativeText, View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { seenHints } from '@/db/schema'
import { Icon } from '@/ui/icon'
import { BAR_HEIGHT } from '@/ui/top-bar'

const HINT = 'tell'
const TABLES = [seenHints]

// Where the + sits from the bar's right edge: the bar's inset, the avatar and the bell, each 44 points with a 4-point gap, then half the +.
const PLUS_FROM_RIGHT = 16 + 44 + 4 + 44 + 4 + 22
const POINTER = 12

const readSeen = (db: Database) =>
  db.select().from(seenHints).where(eq(seenHints.hint, HINT)).get() !==
  undefined

/** Remembers on this phone that the Athlete found the +, so its hint never comes back. */
export const seeTellHint = (db: Database): void => {
  db.insert(seenHints).values({ hint: HINT }).onConflictDoNothing().run()
}

/**
 * Floats under Home's bar, once, pointing at the +, until the + is tapped
 * or the hint is closed; it lies over the content rather than pushing it.
 */
export function TellHint() {
  const db = useDatabase()
  if (useLiveQuery(readSeen, TABLES)) return null
  return (
    <View
      pointerEvents="box-none"
      style={{ top: BAR_HEIGHT + POINTER / 2 }}
      className="absolute inset-x-4 z-20 items-end"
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
            right: PLUS_FROM_RIGHT - 16 - POINTER / 2,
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
  )
}
