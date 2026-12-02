import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { updateChore } from '../../utils/chores'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{
    title?: string
    category?: string
    frequency?: string
    nextDueDate?: string
    assignedUserId?: string | null
    autoRotate?: boolean
    isShared?: boolean
    completed?: boolean
    notes?: string | null
  }>(event)
  return updateChore(userId, id, body || {})
})
