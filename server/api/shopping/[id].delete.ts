import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { deleteShoppingItem } from '../../utils/shopping'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return deleteShoppingItem(userId, id)
})
