import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { createMealPlanEntry } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{
    weekStart?: string
    dayOfWeek?: number
    slot?: string
    title?: string
    ingredients?: string | null
    cookUserId?: string | null
    isShared?: boolean
    notes?: string | null
  }>(event)
  return createMealPlanEntry(userId, body || {})
})
