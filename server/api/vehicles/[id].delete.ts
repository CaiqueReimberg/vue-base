import { getRouterParam } from 'h3'
import { requireAuthUser } from '../../utils/auth'
import { deleteVehicle } from '../../utils/vehicles'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  const id = getRouterParam(event, 'id')!
  return deleteVehicle(userId, id)
})
