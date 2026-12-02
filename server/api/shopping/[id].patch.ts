import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { updateShoppingItem } from '../../utils/shopping'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{
    name?: string
    category?: string
    quantity?: string | null
    estimatedPrice?: number | null
    checked?: boolean
    isShared?: boolean
    notes?: string | null
  }>(event)
  return updateShoppingItem(userId, id, body || {})
})
