import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { updateVehicle } from '../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{
    name?: string
    brandModel?: string | null
    plate?: string | null
    year?: number | null
    fuelType?: string
    currentKm?: number | null
    isShared?: boolean
    notes?: string | null
  }>(event)
  return updateVehicle(userId, id, body || {})
})
