import { request } from './client'

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface MealHouseholdMember {
  id: string
  name: string
  isMe: boolean
}

export interface MealPlanEntry {
  id: string
  weekStart: string
  dayOfWeek: number
  slot: MealSlot
  title: string
  ingredients: string | null
  ingredientsCount: number
  cookUserId: string | null
  cookUserName: string | null
  isShared: boolean
  notes: string | null
  isOwn: boolean
  ownerName: string | null
}

export interface MealPlanDay {
  dayOfWeek: number
  isoDate: string
  dayMonth: string
  shortLabel: string
  fullLabel: string
  isToday: boolean
  entries: MealPlanEntry[]
}

export interface MealFrequentDish {
  title: string
  slot: MealSlot
  ingredients: string
}

export interface MealPlanResponse {
  weekStart: string
  weekEnd: string
  prevWeekStart: string
  nextWeekStart: string
  currentWeekStart: string
  isCurrentWeek: boolean
  todayDate: string
  hasPartner: boolean
  shoppingModuleEnabled: boolean
  householdMembers: MealHouseholdMember[]
  days: MealPlanDay[]
  totalMeals: number
  totalIngredientsCount: number
  frequentDishes: MealFrequentDish[]
  copiedCount?: number
}

export const mealsApi = {
  getWeek(weekStart?: string): Promise<MealPlanResponse> {
    const qs = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : ''
    return request<MealPlanResponse>(`/meals${qs}`)
  },

  create(payload: {
    weekStart: string
    dayOfWeek: number
    slot: MealSlot
    title: string
    ingredients?: string | null
    cookUserId?: string | null
    isShared?: boolean
    notes?: string | null
  }): Promise<MealPlanResponse> {
    return request<MealPlanResponse>('/meals', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  update(
    id: string,
    payload: {
      dayOfWeek?: number
      slot?: MealSlot
      title?: string
      ingredients?: string | null
      cookUserId?: string | null
      isShared?: boolean
      notes?: string | null
    },
  ): Promise<MealPlanResponse> {
    return request<MealPlanResponse>(`/meals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  remove(id: string): Promise<MealPlanResponse> {
    return request<MealPlanResponse>(`/meals/${id}`, {
      method: 'DELETE',
    })
  },

  copyPreviousWeek(weekStart: string): Promise<MealPlanResponse> {
    return request<MealPlanResponse>('/meals/copy-previous', {
      method: 'POST',
      body: JSON.stringify({ weekStart }),
    })
  },

  sendToShoppingList(payload: {
    weekStart?: string
    entryId?: string
  }): Promise<{ addedCount: number; updatedCount: number; totalProcessed: number }> {
    return request<{ addedCount: number; updatedCount: number; totalProcessed: number }>(
      '/meals/to-shopping',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    )
  },
}
