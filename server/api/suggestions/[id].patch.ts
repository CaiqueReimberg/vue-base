import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { updateSuggestion } from '../../utils/suggestions'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{
    title?: string
    description?: string
    category?: string
    status?: string
    adminNote?: string | null
  }>(event)
  return updateSuggestion(userId, id, body || {})
})
