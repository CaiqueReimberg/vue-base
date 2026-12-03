import { request } from './client'

export interface UserProfile {
  id: string
  email: string
  name: string | null
  isPremium: boolean
  invoiceAnalysisEnabled: boolean
  telegramEnabled?: boolean
  telegramConnected?: boolean
  isAdmin: boolean
  soloMode?: boolean
  onboardingCompletedAt?: string | null
  features?: Record<string, boolean>
  hiddenModules?: string[]
  lastAccessAt?: string | null
  createdAt: string
  updatedAt: string
  family: { id: string; name: string; shareOverview?: boolean } | null
  partner: { id: string; email: string; name: string | null } | null
}

export type SystemFeatureMode = 'all' | 'admin_only' | 'disabled'

export interface SystemFeatureFlagItem {
  key: string
  label: string
  description: string
  enabled: boolean
  adminOnly?: boolean
  mode?: SystemFeatureMode
  updatedAt: string
}

export interface AdminUserItem {
  id: string
  email: string
  name: string | null
  hasPartner: boolean
  isPremium: boolean
  invoiceAnalysisEnabled: boolean
  telegramEnabled?: boolean
  telegramConnected?: boolean
  isAdmin: boolean
  lastAccessAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminUsersPaginatedResponse {
  items: AdminUserItem[]
  page: number
  pageSize: number
  total: number
  totalPages: number
  activeLast24hCount?: number
}

export interface UpdateMePayload {
  email?: string
  name?: string
  password?: string
  soloMode?: boolean
  onboardingCompleted?: boolean
  hiddenModules?: string[]
}

export const usersApi = {
  getMe(): Promise<UserProfile> {
    return request<UserProfile>('/users/me')
  },

  updateMe(payload: UpdateMePayload): Promise<UserProfile> {
    return request<UserProfile>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  linkPartner(partnerEmail: string): Promise<UserProfile> {
    return request<UserProfile>('/users/me/partner', {
      method: 'POST',
      body: JSON.stringify({ partnerEmail }),
    })
  },

  unlinkPartner(): Promise<UserProfile> {
    return request<UserProfile>('/users/me/partner', { method: 'DELETE' })
  },

  updatePartnerSettings(payload: { shareOverview: boolean }): Promise<UserProfile> {
    return request<UserProfile>('/users/me/partner', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  listAdminUsers(params?: {
    page?: number
    pageSize?: number
    search?: string
    sort?: 'last_access' | 'created_at'
  }): Promise<AdminUsersPaginatedResponse> {
    const qs = new URLSearchParams()
    if (params?.page) qs.set('page', String(params.page))
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize))
    if (params?.search) qs.set('search', params.search)
    if (params?.sort) qs.set('sort', params.sort)
    const query = qs.toString() ? `?${qs.toString()}` : ''
    return request<AdminUsersPaginatedResponse>(`/admin/users${query}`)
  },

  updateAdminUserFlags(
    userId: string,
    payload: {
      isPremium?: boolean
      invoiceAnalysisEnabled?: boolean
      telegramEnabled?: boolean
      isAdmin?: boolean
    },
  ): Promise<AdminUserItem> {
    return request<AdminUserItem>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },

  listSystemFeatures(): Promise<SystemFeatureFlagItem[]> {
    return request<SystemFeatureFlagItem[]>('/admin/features')
  },

  updateSystemFeature(
    key: string,
    modeOrEnabled: boolean | SystemFeatureMode,
  ): Promise<SystemFeatureFlagItem> {
    const body =
      typeof modeOrEnabled === 'boolean'
        ? { enabled: modeOrEnabled }
        : { mode: modeOrEnabled }
    return request<SystemFeatureFlagItem>(`/admin/features/${key}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
  },
}
