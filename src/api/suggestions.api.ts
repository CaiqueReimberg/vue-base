import { request } from './client'

export type SuggestionCategory = 'feature' | 'improvement' | 'ui' | 'bug'
export type SuggestionStatus = 'open' | 'under_review' | 'planned' | 'done' | 'declined'

export interface SuggestionItem {
  id: string
  title: string
  description: string
  category: SuggestionCategory
  status: SuggestionStatus
  adminNote: string | null
  votesCount: number
  votedByMe: boolean
  isMine: boolean
  authorName: string
  authorEmail?: string | null
  createdAt: string
  updatedAt: string
}

export const suggestionsApi = {
  list(): Promise<SuggestionItem[]> {
    return request<SuggestionItem[]>('/suggestions')
  },

  create(payload: {
    title: string
    description: string
    category: SuggestionCategory
  }): Promise<SuggestionItem> {
    return request<SuggestionItem>('/suggestions', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  toggleVote(id: string): Promise<{
    suggestionId: string
    votedByMe: boolean
    votesCount: number
  }> {
    return request(`/suggestions/${id}/vote`, {
      method: 'POST',
    })
  },

  update(
    id: string,
    payload: {
      title?: string
      description?: string
      category?: SuggestionCategory
      status?: SuggestionStatus
      adminNote?: string | null
    },
  ): Promise<SuggestionItem> {
    return request<SuggestionItem>(`/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  remove(id: string): Promise<{ deleted: boolean }> {
    return request<{ deleted: boolean }>(`/suggestions/${id}`, {
      method: 'DELETE',
    })
  },
}
