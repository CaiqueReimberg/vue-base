import { getQuery } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { getMealPlanResponse } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const query = getQuery(event)
  const weekStart = typeof query.weekStart === 'string' ? query.weekStart : undefined
  return getMealPlanResponse(userId, weekStart)
})
