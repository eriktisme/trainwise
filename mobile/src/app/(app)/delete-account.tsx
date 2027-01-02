import { getClerkInstance, isClerkAPIResponseError, useAuth } from '@clerk/expo'
import { ErasedAccount } from '@repo/contracts'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { Alert, View } from 'react-native'

import {
  type Erasing,
  type ErasingIntent,
  nextErasing,
  noteErased,
  settleErasure,
  START,
} from '@/account/erasure'
import { erasureMarker } from '@/account/erasure-marker'
import { callApi, whyNotReached } from '@/api/client'
import { CANNOT_REACH } from '@/api/no-answer'
import { pausedDatabase, pauseSyncing } from '@/db/database'
import { followProductEvents } from '@/product-events/follow'
import { StillBilledNote } from '@/subscription/still-billed'
import { syncInBackground } from '@/update/sync'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

// Everything erasing takes, in the Athlete's words, so the confirmation names what goes.
const WHAT_GOES = [
  {
    title: 'Your profile, thresholds and zones',
  },
  {
    title: 'Your goal events, availability and time off',
  },
  {
    title: 'Your activities',
    detail: 'Your training stays in Intervals.icu',
  },
  {
    title: 'Your Intervals.icu connection',
    detail: "TrainWise's access is withdrawn there",
  },
  {
    title: 'Your sign-in',
    detail: 'You cannot sign in to this account again',
  },
] as const

const FAILURES = {
  offline: {
    title: 'Deleting needs a connection',
    message: 'Nothing was deleted. Connect to the internet, then try again.',
  },
  unreachable: {
    title: 'Nothing was deleted',
    message: `${CANNOT_REACH} Try again once it can.`,
  },
  unsure: {
    title: 'TrainWise did not answer',
    message:
      'Your account may be partly or fully deleted. Try again once TrainWise can be reached; it carries on where it stopped.',
  },
  synthetic: {
    title: 'This athlete is made up',
    message:
      'A made-up athlete, kept for demos, cannot be deleted this way. Nothing was deleted.',
  },
} as const

// Names the wait the API asked for, or a minute when it named none.
const unavailable = (retryAfterSeconds = 60) => {
  const wait =
    retryAfterSeconds < 60
      ? `${retryAfterSeconds} seconds`
      : retryAfterSeconds === 60
        ? 'a minute'
        : `${Math.ceil(retryAfterSeconds / 60)} minutes`
  return {
    title: 'Not finished yet',
    message: `TrainWise could not reach a service it needs for this, so your account is not fully deleted. Try again in ${wait}; it carries on where it stopped.`,
  }
}

/**
 * Deletes the Athlete's account, after naming what goes and asking as iOS
 * asks before deleting a Conversation: TrainWise erases it, then the app signs
 * out and deletes its own copy.
 */
export default function DeleteAccountScreen() {
  const { userId, signOut } = useAuth()
  const [erasing, act, busy] = useActionState(
    (_: Erasing, intent: ErasingIntent) =>
      nextErasing(
        {
          whyNotReached,
          begun: () => erasureMarker.erasing() === userId,
          begin: () => {
            if (userId == null) return
            erasureMarker.mark(userId)
            pauseSyncing(userId)
          },
          erase: () => callApi('/v1/me', ErasedAccount, { method: 'DELETE' }),
          userGone: async () => {
            try {
              await getClerkInstance().user?.reload()
              return false
            } catch (error) {
              return (
                isClerkAPIResponseError(error) &&
                (error.status === 401 || error.status === 404)
              )
            }
          },
          finish: async () => {
            noteErased(true)
            // Clerk has already deleted the User, so its own sign-out may fail; the phone forgets them anyway.
            await signOut().catch(() => undefined)
            settleErasure(erasureMarker, null)
          },
          keep: () => {
            if (userId == null) return
            erasureMarker.clear()
            const db = pausedDatabase(userId)
            if (db === undefined) return
            syncInBackground(db)
            followProductEvents(db, userId)
          },
        },
        intent
      ),
    START
  )
  const send = (intent: ErasingIntent) => startTransition(() => act(intent))
  const confirm = () =>
    Alert.alert(
      'Delete your account?',
      'Everything above is erased from TrainWise for good, and you cannot sign in to this account again.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => send('cancel') },
        { text: 'Delete', style: 'destructive', onPress: () => send('erase') },
      ]
    )
  const asking =
    erasing.step === 'start' ||
    (erasing.step === 'failed' && erasing.reason !== 'synthetic')

  return (
    <View testID="delete-account" className="flex-1 bg-background">
      <Screen title="Delete your account" back="Home">
        <Text>
          Deleting your account erases everything TrainWise keeps about you, for
          good:
        </Text>
        <Card>
          <View>
            {WHAT_GOES.map((item, index) => (
              <ListRow
                key={item.title}
                title={item.title}
                detail={'detail' in item ? item.detail : undefined}
                last={index === WHAT_GOES.length - 1}
              />
            ))}
          </View>
        </Card>
        <StillBilledNote />
        {erasing.step === 'failed' ? (
          <View testID={`delete-account-${erasing.reason}`}>
            <ErrorState
              {...(erasing.reason === 'unavailable'
                ? unavailable(erasing.retryAfterSeconds)
                : FAILURES[erasing.reason])}
            />
          </View>
        ) : null}
        {busy ? (
          <View testID="deleting-account">
            <LoadingState label="Deleting your account" />
          </View>
        ) : asking ? (
          <View className="gap-3">
            <Button
              testID="start-delete-account"
              label={
                erasing.step === 'failed' ? 'Try again' : 'Delete my account'
              }
              variant="destructive"
              onPress={confirm}
            />
            {erasing.step === 'failed' ? (
              // A failed attempt has stopped syncing, so leaving needs a way that starts it again.
              <Button
                testID="keep-account"
                label="Keep my account"
                variant="outline"
                onPress={() => send('cancel')}
              />
            ) : null}
          </View>
        ) : (
          <Button
            label="Back to Home"
            variant="outline"
            onPress={() => router.replace('/')}
          />
        )}
      </Screen>
    </View>
  )
}
