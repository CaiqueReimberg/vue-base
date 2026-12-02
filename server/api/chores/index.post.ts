import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { createChore } from '../../utils/chores'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const body = await readBody<{
    title?: string
    category?: string
    frequency?: string
    nextDueDate?: string
    assignedUserId?: string | null
    autoRotate?: boolean
    isShared?: boolean
    notes?: string | null
  }>(event)
  return createChore(userId, body || {})
})
