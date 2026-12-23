import { BANDS, loadOf } from './intensity'
import type { EnduranceWorkout } from './plan'
import { TEMPLATES } from './templates'

/** A hard session at its Template's shortest intervals, which the engine never goes below; null when it is already there. */
export const atShortest = (w: EnduranceWorkout): EnduranceWorkout | null => {
  const { shape } = TEMPLATES[w.template]
  const { main, warmUp, coolDown } = w
  if (shape.kind !== 'intervals' || !('repeats' in main)) return null
  const repeats = Math.min(main.repeats, shape.repeats[0])
  const workMinutes = Math.min(main.work.minutes, shape.workMinutes[0])
  const recovery = repeats > 1 ? main.recovery : null
  const easyMinutes = (warmUp?.minutes ?? 0) + (coolDown?.minutes ?? 0)
  const recoveryMinutes = (repeats - 1) * (recovery?.minutes ?? 0)
  const minutes = easyMinutes + repeats * workMinutes + recoveryMinutes
  if (minutes >= w.minutes) return null
  return {
    ...w,
    minutes,
    trainingLoad: Math.round(
      loadOf(easyMinutes, BANDS.endurance.factor) +
        loadOf(repeats * workMinutes, BANDS[main.work.intensity].factor) +
        loadOf(recoveryMinutes, BANDS.recovery.factor)
    ),
    main: { repeats, work: { ...main.work, minutes: workMinutes }, recovery },
  }
}
