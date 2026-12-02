import { requireAuthUser } from '../../utils/auth'
import { getVehiclesResponse } from '../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  return getVehiclesResponse(userId)
})
