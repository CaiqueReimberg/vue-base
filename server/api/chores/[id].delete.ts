import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { deleteChore } from '../../utils/chores'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return deleteChore(userId, id)
})
