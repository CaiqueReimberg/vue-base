import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../../../utils/auth'
import { deleteVehicleRecord } from '../../../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const vehicleId = getRouterParam(event, 'id')!
  const recordId = getRouterParam(event, 'recordId')!
  return deleteVehicleRecord(userId, vehicleId, recordId)
})
