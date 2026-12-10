import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import type { Permission } from './notice'
import { NOTIFIER } from './notifier'

/*
 * Whether this phone lets TrainWise notify, read again each time the app
 * comes back to the front, as after the Athlete changed it in Settings or
 * answered the phone's question. Undefined until the phone first answers.
 */
let permission: Permission | undefined

const subscribe = (onChange: () => void): (() => void) => {
  const read = () =>
    void NOTIFIER.permission().then((next) => {
      if (next === permission) return
      permission = next
      onChange()
    })
  read()
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') read()
  })
  return () => subscription.remove()
}

/** This phone's permission to notify, following it as it changes. */
export const useNotifyPermission = (): Permission | undefined =>
  useSyncExternalStore(subscribe, () => permission)
