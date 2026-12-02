import { readBody } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { createVehicle } from '../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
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
  return createVehicle(userId, body || {})
})
