import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { deleteMealPlanEntry } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return deleteMealPlanEntry(userId, id)
})
