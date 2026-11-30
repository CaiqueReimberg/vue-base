import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { createSuggestion } from '../../utils/suggestions'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{
    title?: string
    description?: string
    category?: string
  }>(event)
  return createSuggestion(userId, body || {})
})
