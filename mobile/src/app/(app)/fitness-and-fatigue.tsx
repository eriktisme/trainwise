import { readTraining, TRAINING_TABLES } from '@/condition/training'
import { useLiveQuery } from '@/db/live-query'
import { SectionScreen } from '@/progress/section-screen'
import { TrainingCharts } from '@/progress/training-charts'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

/** Progress's Fitness and fatigue section: the charts of the athlete's training over a range they pick. */
export default function FitnessAndFatigueScreen() {
  const rows = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const state = screenState(rows.length > 0, update)
  return (
    <SectionScreen section="fitness-and-fatigue">
      {state === 'ready' ? (
        <TrainingCharts rows={rows} />
      ) : (
        <NotYet
          state={state}
          empty={{
            title: 'No progress yet',
            message:
              'Your fitness, fatigue and form show up here once your training history is in.',
          }}
        />
      )}
    </SectionScreen>
  )
}
