import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { copyPreviousWeekMeals } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{ weekStart?: string }>(event)
  return copyPreviousWeekMeals(userId, body?.weekStart)
})
