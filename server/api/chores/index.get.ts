import { requireAuthUser } from '../../utils/auth'
import { getChoresResponse } from '../../utils/chores'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  return getChoresResponse(userId)
})
