import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { sendMealsToShoppingList } from '../../utils/meal-plan'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{ weekStart?: string; entryId?: string }>(event)
  return sendMealsToShoppingList(userId, body || {})
})
