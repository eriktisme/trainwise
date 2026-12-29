import { setStringAsync } from 'expo-clipboard'
import { type ReactNode, startTransition, useActionState } from 'react'
import { Alert, View } from 'react-native'

import { CANNOT_REACH, NO_ANSWER_TITLES } from '@/api/no-answer'
import { type ExportTokenStatus, useExportToken } from '@/export/export-token'
import { type NotShared, shareExport } from '@/export/share-export'
import { lastUsedLine, tokenLine } from '@/export/wording'
import { useToday } from '@/format/today'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Screen } from '@/ui/screen'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'

const NOT_SHARED: Record<
  NotShared,
  { readonly title: string; readonly message: string }
> = {
  offline: {
    title: 'You’re offline',
    message:
      'Your copy is made on TrainWise’s server, so it needs a connection. Try again once you’re back online.',
  },
  unreachable: {
    title: NO_ANSWER_TITLES.unreachable,
    message: `${CANNOT_REACH} Nothing was shared, so try again once it can.`,
  },
  failed: {
    title: 'Something went wrong at TrainWise',
    message: 'Nothing was shared. This is usually brief, so try again soon.',
  },
}

// Making one replaces the token before it, so an answer that got lost may have stopped the old one.
const TOKEN_UNSURE = {
  title: 'TrainWise did not answer',
  message: `${CANNOT_REACH} What you asked may or may not have been done, so look again once it can.`,
}

const TOKEN_FAILED = {
  title: 'Something went wrong',
  message:
    'Below is how your token stands now. If you were making one and it shows here, delete it and make another, since TrainWise shows a token only once.',
}

function Section({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactNode
}) {
  return (
    <View className="gap-3">
      <Text variant="label" tone="muted" accessibilityRole="header">
        {label}
      </Text>
      {children}
    </View>
  )
}

/**
 * The Athlete's own Export: a copy of their training story as one file to
 * share where they choose, and an Export Token, so a script of their own
 * can fetch the same copy, which only reads it.
 */
export default function ExportScreen() {
  const today = useToday()
  // The button shows it is working while the copy is made and the share sheet is open.
  const [notShared, settle] = useActionState(
    (_: NotShared | undefined, next: NotShared | undefined) => next,
    undefined
  )
  const share = async () => {
    const next = await shareExport(today)
    startTransition(() => settle(next))
  }

  return (
    <View testID="export" className="flex-1 bg-background">
      <Screen title="Export your data" back="Home">
        <Text>
          One file with each Weekly Review and whether you kept the week, every
          change TrainWise proposed and your answer, how each goal event’s
          forecast moved, and the activities TrainWise counted.
        </Text>
        {notShared === undefined ? null : (
          <View testID={`export-${notShared}`}>
            <ErrorState {...NOT_SHARED[notShared]} />
          </View>
        )}
        <Button
          testID="share-export"
          label="Share a copy"
          hint="Opens the share sheet with your data as a JSON file"
          onPress={share}
        />
        <Section label="Token for your own scripts">
          <Text variant="caption">
            Lets a script of yours fetch this copy without signing in. It can
            only read it, never change your plan or talk to the Coach, and works
            for 90 days.
          </Text>
          <TokenPart />
        </Section>
      </Screen>
    </View>
  )
}

function TokenPart() {
  const { state, make, renew, remove, recheck } = useExportToken()
  // Kept only while the screen is open: TrainWise keeps its fingerprint, never the token.
  // Done puts it away, so the screen shows the token as it will from then on.
  const [made, makeOrPutAway, making] = useActionState(
    async (
      _: string | null | undefined,
      step: 'make' | 'done'
    ): Promise<string | null | undefined> =>
      step === 'done' ? undefined : ((await make()) ?? null),
    undefined
  )
  const [failed, act, acting] = useActionState(
    async (_: boolean, run: () => Promise<boolean>) => !(await run()),
    false
  )
  const confirmDelete = () =>
    Alert.alert(
      'Delete your token?',
      'A script using it can no longer fetch your data. You can make a new one at any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => startTransition(() => act(remove)),
        },
      ]
    )

  return (
    <Waiting
      waiting={state.status === 'checking'}
      placeholder={
        <Placeholder label="Checking your token">
          <View className="gap-2 rounded-2xl border border-border p-4">
            <PlaceholderBlock className="h-5 w-40" />
            <PlaceholderBlock className="h-4 w-56" />
          </View>
        </Placeholder>
      }
      longer="Your token’s status is taking longer than usual. It fills in by itself."
    >
      {(made === null || failed) && state.status !== 'unknown' ? (
        <View testID="export-token-failed">
          <ErrorState {...TOKEN_FAILED} />
        </View>
      ) : null}
      {making || acting ? (
        <LoadingState label="Asking TrainWise" />
      ) : (
        <Token
          state={state}
          made={made ?? undefined}
          make={() => startTransition(() => makeOrPutAway('make'))}
          putAway={() => startTransition(() => makeOrPutAway('done'))}
          renew={() => startTransition(() => act(renew))}
          remove={confirmDelete}
          recheck={() => void recheck()}
          unsure={made === null || failed}
        />
      )}
    </Waiting>
  )
}

function Token({
  state,
  made,
  make,
  putAway,
  renew,
  remove,
  recheck,
  unsure,
}: {
  readonly state: ExportTokenStatus
  readonly made: string | undefined
  readonly make: () => void
  readonly putAway: () => void
  readonly renew: () => void
  readonly remove: () => void
  readonly recheck: () => void
  /** The last thing asked got no answer that said it was done. */
  readonly unsure: boolean
}) {
  const today = useToday()
  if (state.status === 'checking') return null
  if (state.status === 'unknown')
    return (
      <View testID="export-token-unknown">
        <ErrorState
          {...(unsure
            ? TOKEN_UNSURE
            : {
                title: 'Could not check',
                message:
                  'TrainWise did not say whether you have a token. Nothing has changed.',
              })}
          onRetry={recheck}
        />
      </View>
    )
  if (state.status === 'none')
    return (
      <Button
        testID="make-export-token"
        label="Make a token"
        variant="outline"
        onPress={make}
      />
    )
  const { current, line } = tokenLine(state.token, today)
  if (made !== undefined)
    return <MadeToken token={made} line={line} putAway={putAway} />
  return (
    <Card>
      <View className="gap-1">
        <Text variant="heading">
          {current ? 'You have a token' : 'Your token stopped working'}
        </Text>
        <Text testID="export-token-expiry" variant="caption">
          {line}
        </Text>
        <Text testID="export-token-last-used" variant="caption">
          {lastUsedLine(state.token)}
        </Text>
      </View>
      <Button
        testID="renew-export-token"
        label="Renew for 90 days"
        variant="outline"
        onPress={renew}
      />
      <Button
        testID="delete-export-token"
        label="Delete token"
        variant="outline"
        onPress={remove}
      />
    </Card>
  )
}

/** The token just made, shown this once, until Done puts it away. */
function MadeToken({
  token,
  line,
  putAway,
}: {
  readonly token: string
  readonly line: string
  readonly putAway: () => void
}) {
  const [copied, copy] = useActionState(async () => {
    await setStringAsync(token)
    return true
  }, false)
  return (
    <Card>
      <View testID="export-token-made" className="gap-2">
        <Text variant="heading">Copy it now</Text>
        <Text variant="caption">
          TrainWise shows it only once. Keep it somewhere safe, such as a
          password manager. {line}.
        </Text>
      </View>
      <View className="rounded-lg bg-surface p-3">
        {/* One long word, so it wraps at any letter rather than shrinking to fit one line. */}
        <Text
          testID="export-token-value"
          variant="caption"
          tone="foreground"
          selectable
          adjustsFontSizeToFit={false}
          numberOfLines={0}
        >
          {token}
        </Text>
      </View>
      <Button
        testID="copy-export-token"
        label={copied ? 'Copied' : 'Copy token'}
        variant="outline"
        onPress={() => startTransition(copy)}
      />
      <Button
        testID="done-export-token"
        label="Done"
        // Outlined like the card's other actions, so the card ends on a drawn edge and its padding reads even.
        variant="outline"
        onPress={putAway}
      />
    </Card>
  )
}
