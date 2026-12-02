import { request } from './client'

export type ChoreCategory =
  | 'cozinha'
  | 'banheiro'
  | 'quartos_sala'
  | 'lavanderia'
  | 'externo_pets'
  | 'geral'

export type ChoreFrequency = 'once' | 'daily' | 'weekly' | 'biweekly' | 'monthly'

export interface HouseholdMemberOption {
  id: string
  name: string
  isMe: boolean
}

export interface ChoreItem {
  id: string
  title: string
  category: ChoreCategory
  frequency: ChoreFrequency
  nextDueDate: string
  daysUntilDue: number
  isOverdue: boolean
  isDueToday: boolean
  assignedUserId: string | null
  assignedUserName: string | null
  autoRotate: boolean
  isShared: boolean
  completed: boolean
  lastCompletedAt: string | null
  lastCompletedByName: string | null
  completedCount: number
  notes: string | null
  isOwn: boolean
  ownerName: string | null
  createdAt: string
}

export interface ChoreMemberBalance {
  userId: string
  name: string
  isMe: boolean
  count: number
  percentage: number
}

export interface ChoresResponse {
  todayDate: string
  hasPartner: boolean
  householdMembers: HouseholdMemberOption[]
  items: ChoreItem[]
  coupleBalance: {
    referenceMonth: string
    totalCompleted: number
    members: ChoreMemberBalance[]
  }
  starterSuggestions: Array<{
    title: string
    category: ChoreCategory
    frequency: ChoreFrequency
  }>
}

export const choresApi = {
  getAll(): Promise<ChoresResponse> {
    return request<ChoresResponse>('/chores')
  },

  create(payload: {
    title: string
    category?: ChoreCategory
    frequency?: ChoreFrequency
    nextDueDate?: string
    assignedUserId?: string | null
    autoRotate?: boolean
    isShared?: boolean
    notes?: string | null
  }): Promise<ChoresResponse> {
    return request<ChoresResponse>('/chores', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  update(
    id: string,
    payload: {
      title?: string
      category?: ChoreCategory
      frequency?: ChoreFrequency
      nextDueDate?: string
      assignedUserId?: string | null
      autoRotate?: boolean
      isShared?: boolean
      completed?: boolean
      notes?: string | null
    },
  ): Promise<ChoresResponse> {
    return request<ChoresResponse>(`/chores/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  complete(id: string): Promise<ChoresResponse> {
    return request<ChoresResponse>(`/chores/${id}/complete`, {
      method: 'POST',
    })
  },

  remove(id: string): Promise<ChoresResponse> {
    return request<ChoresResponse>(`/chores/${id}`, {
      method: 'DELETE',
    })
  },
}
