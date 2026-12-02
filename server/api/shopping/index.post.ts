import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { createShoppingItem } from '../../utils/shopping'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{
    name?: string
    category?: string
    quantity?: string | null
    estimatedPrice?: number | null
    isShared?: boolean
    notes?: string | null
  }>(event)
  return createShoppingItem(userId, body || {})
})
