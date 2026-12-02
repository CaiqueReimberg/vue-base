import { request } from './client'

export type VehicleFuelType =
  | 'flex'
  | 'gasolina'
  | 'etanol'
  | 'diesel'
  | 'hibrido'
  | 'eletrico'

export type VehicleRecordType =
  | 'manutencao'
  | 'documento'
  | 'abastecimento'
  | 'estetica'

export interface VehicleAlert {
  recordId: string
  title: string
  type: VehicleRecordType
  severity: 'overdue' | 'soon' | 'scheduled'
  kmRemaining: number | null
  daysRemaining: number | null
  nextDueKm: number | null
  nextDueDate: string | null
}

export interface VehicleRecord {
  id: string
  vehicleId: string
  type: VehicleRecordType
  title: string
  serviceDate: string
  kmAtService: number | null
  cost: number | null
  nextDueDate: string | null
  nextDueKm: number | null
  shopName: string | null
  notes: string | null
  hasLinkedExpense: boolean
  authorName: string | null
}

export interface VehicleItem {
  id: string
  name: string
  brandModel: string | null
  plate: string | null
  year: number | null
  fuelType: VehicleFuelType
  currentKm: number
  isShared: boolean
  notes: string | null
  isOwn: boolean
  ownerName: string | null
  totalSpentYear: number
  totalSpentAllTime: number
  alerts: VehicleAlert[]
  records: VehicleRecord[]
}

export interface VehiclesResponse {
  todayDate: string
  hasPartner: boolean
  vehicles: VehicleItem[]
}

export const vehiclesApi = {
  getAll(): Promise<VehiclesResponse> {
    return request<VehiclesResponse>('/vehicles')
  },

  createVehicle(payload: {
    name: string
    brandModel?: string | null
    plate?: string | null
    year?: number | null
    fuelType?: VehicleFuelType
    currentKm?: number | null
    isShared?: boolean
    notes?: string | null
  }): Promise<VehiclesResponse> {
    return request<VehiclesResponse>('/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  updateVehicle(
    id: string,
    payload: {
      name?: string
      brandModel?: string | null
      plate?: string | null
      year?: number | null
      fuelType?: VehicleFuelType
      currentKm?: number | null
      isShared?: boolean
      notes?: string | null
    },
  ): Promise<VehiclesResponse> {
    return request<VehiclesResponse>(`/vehicles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  removeVehicle(id: string): Promise<VehiclesResponse> {
    return request<VehiclesResponse>(`/vehicles/${id}`, {
      method: 'DELETE',
    })
  },

  createRecord(
    vehicleId: string,
    payload: {
      type: VehicleRecordType
      title: string
      serviceDate: string
      kmAtService?: number | null
      cost?: number | null
      nextDueDate?: string | null
      nextDueKm?: number | null
      shopName?: string | null
      notes?: string | null
      recordExpense?: boolean
    },
  ): Promise<VehiclesResponse> {
    return request<VehiclesResponse>(`/vehicles/${vehicleId}/records`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  removeRecord(vehicleId: string, recordId: string): Promise<VehiclesResponse> {
    return request<VehiclesResponse>(`/vehicles/${vehicleId}/records/${recordId}`, {
      method: 'DELETE',
    })
  },
}
