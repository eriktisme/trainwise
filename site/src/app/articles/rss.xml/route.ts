import { articles } from 'virtual:content'

import { feedOf } from '../../../content/feed'
import { ARTICLES } from '../../../content/site'

export const dynamic = 'force-static'

export const GET = () =>
  feedOf(ARTICLES, 'Articles about training with TrainWise.', articles)
