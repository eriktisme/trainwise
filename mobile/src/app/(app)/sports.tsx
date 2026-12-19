import { router } from 'expo-router'

import { confirmSaved } from '@/ui/saved'
import { SportsForm } from '@/sports/sports-form'
import { AfterFirstUpdate } from '@/update/first-update'
import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/** Which Sports the Athlete's plan trains. */
export default function SportsScreen() {
  return (
    <Screen title="What you train" back="Home">
      <Text variant="caption">
        Your plan trains only what is ticked. A goal event in a sport left out
        still gets trained for.
      </Text>
      <ListRow
        testID="open-your-exercises"
        title="Your exercises"
        detail="The ones from Hevy you like and avoid"
        onPress={() => router.push('/your-exercises')}
        last
      />
      <AfterFirstUpdate what="the sports you chose before">
        <SportsForm
          saveLabel="Save"
          onSaved={() => {
            confirmSaved()
            router.back()
          }}
        />
      </AfterFirstUpdate>
    </Screen>
  )
}
