import { requireAuthUser } from '../../utils/auth'
import { listSuggestionsForViewer } from '../../utils/suggestions'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  return listSuggestionsForViewer(userId)
})
