import { requireAuthUser } from '../../utils/auth'
import { getShoppingListResponse } from '../../utils/shopping'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  return getShoppingListResponse(userId)
})
