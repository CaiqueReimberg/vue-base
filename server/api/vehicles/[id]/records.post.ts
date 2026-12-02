import { getRouterParam, readBody } from 'h3'
import { requireAuthUser } from '../../../utils/auth'
import { createVehicleRecord } from '../../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const vehicleId = getRouterParam(event, 'id')!
  const body = await readBody<{
    type?: string
    title?: string
    serviceDate?: string
    kmAtService?: number | null
    cost?: number | null
    nextDueDate?: string | null
    nextDueKm?: number | null
    shopName?: string | null
    notes?: string | null
    recordExpense?: boolean
  }>(event)
  return createVehicleRecord(userId, vehicleId, body || {})
})
