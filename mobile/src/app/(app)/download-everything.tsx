import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import type { NotCopied } from '@/data-copy/data-copy'
import { downloadEverything } from '@/data-copy/share-data-copy'
import { useToday } from '@/format/today'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { ErrorState, LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

const NOT_COPIED: Record<
  NotCopied,
  { readonly title: string; readonly message: string }
> = {
  offline: {
    title: 'You’re offline',
    message:
      'The file is made on TrainWise’s server, so it needs a signal. Try again once you’re back online.',
  },
  'too many': {
    title: 'That was a lot of downloads',
    message: 'Try again in a minute.',
  },
  failed: {
    title: 'The download did not finish',
    message:
      'Nothing was shared or kept on this phone. Check your signal and try again in a minute.',
  },
}

/** The Athlete's Data Copy, downloaded and handed to the phone's own share sheet. */
export default function DownloadEverythingScreen() {
  const today = useToday()
  const [notCopied, download, busy] = useActionState(
    (): Promise<NotCopied | undefined> => downloadEverything(today),
    undefined
  )

  return (
    <View testID="download-everything" className="flex-1 bg-background">
      <Screen title="Download everything" back="Home">
        <Text>
          One JSON file with everything TrainWise keeps about you: your profile
          and email, your plan and goal events, your activities, your sleep and
          other health data, pain you reported and what you asked the Coach.
        </Text>
        <Text>
          It holds health data, so save it somewhere only you can open.
        </Text>
        {notCopied === undefined || busy ? null : (
          <View testID={`download-${notCopied.replace(' ', '-')}`}>
            <ErrorState {...NOT_COPIED[notCopied]} />
          </View>
        )}
        {busy ? (
          <View testID="downloading">
            <LoadingState label="Making your file. Years of training can take a minute." />
          </View>
        ) : (
          <Button
            testID="start-download"
            label={notCopied === undefined ? 'Download' : 'Try again'}
            hint="Opens the share sheet with the file once it is ready"
            onPress={() => startTransition(download)}
          />
        )}
      </Screen>
    </View>
  )
}
