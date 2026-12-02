import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { checkoutShoppingItems } from '../../utils/shopping'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{
    scope?: 'shared' | 'individual'
    recordExpense?: boolean
    totalAmount?: number
    description?: string
  }>(event)
  return checkoutShoppingItems(userId, body || {})
})
