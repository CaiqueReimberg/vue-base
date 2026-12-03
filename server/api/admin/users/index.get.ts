import { desc } from 'drizzle-orm'
import { getQuery } from 'h3'
import { db } from '../../../database'
import { users } from '../../../database/schema'
import { requireAuthUser } from '../../../utils/auth'
import { assertAdminUser } from '../../../utils/household'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  await assertAdminUser(userId)

  const query = getQuery(event)
  const page = Math.max(1, Number(query.page) || 1)
  const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 10))
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : ''
  const sort = query.sort === 'created_at' ? 'created_at' : 'last_access'

  const allUsers = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      familyId: users.familyId,
      isPremium: users.isPremium,
      invoiceAnalysisEnabled: users.invoiceAnalysisEnabled,
      telegramEnabled: users.telegramEnabled,
      telegramChatId: users.telegramChatId,
      isAdmin: users.isAdmin,
      lastAccessAt: users.lastAccessAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000
  const activeLast24hCount = allUsers.filter((u) => {
    if (!u.lastAccessAt) return false
    const t = Date.parse(u.lastAccessAt)
    return Number.isFinite(t) && t >= cutoff24h
  }).length

  const filtered = search
    ? allUsers.filter(
        (u) =>
          u.email.toLowerCase().includes(search) ||
          (u.name && u.name.toLowerCase().includes(search)),
      )
    : [...allUsers]

  if (sort === 'last_access') {
    filtered.sort((a, b) => {
      const ta = a.lastAccessAt ? Date.parse(a.lastAccessAt) : 0
      const tb = b.lastAccessAt ? Date.parse(b.lastAccessAt) : 0
      if (tb !== ta) return tb - ta
      return (b.createdAt || '').localeCompare(a.createdAt || '')
    })
  }

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const paginated = filtered.slice(start, start + pageSize)

  return {
    items: paginated.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name ?? null,
      hasPartner: Boolean(u.familyId),
      isPremium: Boolean(u.isPremium),
      invoiceAnalysisEnabled: Boolean(u.invoiceAnalysisEnabled),
      telegramEnabled: Boolean(u.telegramEnabled),
      telegramConnected: Boolean(u.telegramChatId),
      isAdmin: Boolean(u.isAdmin),
      lastAccessAt: u.lastAccessAt ?? null,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    })),
    page: safePage,
    pageSize,
    total,
    totalPages,
    activeLast24hCount,
  }
})
