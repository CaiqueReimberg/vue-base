import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { deleteSuggestion } from '../../utils/suggestions'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return deleteSuggestion(userId, id)
})
