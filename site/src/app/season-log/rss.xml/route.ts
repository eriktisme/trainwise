import { entries } from 'virtual:content'

import { feedOf } from '../../../content/feed'
import { SEASON_LOG } from '../../../content/site'

export const dynamic = 'force-static'

export const GET = () =>
  feedOf(
    SEASON_LOG,
    'One real season coached by TrainWise, week by week.',
    entries
  )
