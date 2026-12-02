import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../../utils/auth'
import { completeChore } from '../../../utils/chores'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return completeChore(userId, id)
})
