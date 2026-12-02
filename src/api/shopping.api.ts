import type { PublicOwner } from '@/types/owner'
import { request } from './client'

export type ShoppingCategory =
  | 'hortifruti'
  | 'carnes'
  | 'laticinios'
  | 'mercearia'
  | 'bebidas'
  | 'limpeza'
  | 'higiene'
  | 'casa'
  | 'outros'

export interface ShoppingItem {
  id: string
  name: string
  category: ShoppingCategory
  quantity: string | null
  estimatedPrice: number | null
  checked: boolean
  checkedAt: string | null
  isShared: boolean
  notes: string | null
  owner: PublicOwner | null
  isMine: boolean
  createdAt: string
  updatedAt: string
}

export interface ShoppingFrequentSuggestion {
  name: string
  category: ShoppingCategory
  defaultQuantity: string | null
  timesAdded: number
}

export interface ShoppingListResponse {
  items: ShoppingItem[]
  frequentSuggestions: ShoppingFrequentSuggestion[]
  clearedCount?: number
  createdExpenseId?: string | null
}

export const shoppingApi = {
  getAll(): Promise<ShoppingListResponse> {
    return request<ShoppingListResponse>('/shopping')
  },

  create(payload: {
    name: string
    category?: ShoppingCategory
    quantity?: string | null
    estimatedPrice?: number | null
    isShared?: boolean
    notes?: string | null
  }): Promise<ShoppingListResponse> {
    return request<ShoppingListResponse>('/shopping', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  update(
    id: string,
    payload: {
      name?: string
      category?: ShoppingCategory
      quantity?: string | null
      estimatedPrice?: number | null
      checked?: boolean
      isShared?: boolean
      notes?: string | null
    },
  ): Promise<ShoppingListResponse> {
    return request<ShoppingListResponse>(`/shopping/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  remove(id: string): Promise<ShoppingListResponse> {
    return request<ShoppingListResponse>(`/shopping/${id}`, {
      method: 'DELETE',
    })
  },

  checkout(payload: {
    scope?: 'shared' | 'individual'
    recordExpense?: boolean
    totalAmount?: number
    description?: string
  }): Promise<ShoppingListResponse> {
    return request<ShoppingListResponse>('/shopping/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
}
