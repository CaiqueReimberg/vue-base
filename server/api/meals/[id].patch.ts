import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { updateMealPlanEntry } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{
    dayOfWeek?: number
    slot?: string
    title?: string
    ingredients?: string | null
    cookUserId?: string | null
    isShared?: boolean
    notes?: string | null
  }>(event)
  return updateMealPlanEntry(userId, id, body || {})
})
