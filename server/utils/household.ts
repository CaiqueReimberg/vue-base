import { eq, inArray } from 'drizzle-orm'
import { db } from '../database'
import { families, featureFlags, users } from '../database/schema'
import { badRequest, notFound, type PublicUser, toPublicUser } from './auth'

export const DEFAULT_FEATURE_FLAGS: Array<{
  key: string
  label: string
  description: string
  enabled: boolean
  adminOnly?: boolean
}> = [
  {
    key: 'accounts',
    label: 'Dinheiro Guardado (CDBs)',
    description: 'Controle de contas, reservas e CDBs',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'invoices',
    label: 'Análise de Faturas (IA)',
    description: 'Destrinchador de faturas OFX e CSV com Gemini (também exige permissão no usuário)',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'monthly_control',
    label: 'Contas Fixas',
    description: 'Gestão de contas fixas e recorrentes do mês',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'debts',
    label: 'Dívidas & Parcelas',
    description: 'Controle de financiamentos e compras parceladas',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'cards',
    label: 'Cartões & Faturas',
    description: 'Cadastro de cartões de crédito e lançamento mensal de faturas',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'agenda',
    label: 'Agenda de Vencimentos',
    description: 'Calendário de vencimentos do mês',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'telegram',
    label: 'Avisos no Telegram',
    description: 'Sessão de vínculo com Bot do Telegram e alertas diários de vencimento',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'suggestions',
    label: 'Sugestões & Ideias',
    description: 'Mural colaborativo para usuários enviarem ideias, votarem e acompanharem entregas',
    enabled: true,
    adminOnly: false,
  },
  {
    key: 'shopping_list',
    label: 'Lista de Compras (Casa)',
    description: 'Lista de mercado inteligente por setor no contexto Casa e Rotina',
    enabled: true,
    adminOnly: true,
  },
  {
    key: 'chores',
    label: 'Afazeres da Casa',
    description: 'Tarefas domésticas, divisão justa e rodízio automático do casal',
    enabled: true,
    adminOnly: true,
  },
  {
    key: 'meal_plan',
    label: 'Cardápio da Semana',
    description: 'Planejamento semanal de refeições integrado à Lista de Compras',
    enabled: true,
    adminOnly: true,
  },
  {
    key: 'vehicles',
    label: 'Histórico do Carro',
    description: 'Garagem, revisões por KM ou data, documentos e gastos do veículo',
    enabled: true,
    adminOnly: true,
  },
]

export function parseHiddenModules(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((s) => s.trim()),
      ),
    )
  } catch {
    return []
  }
}

export async function getSystemFeatureFlagsMap(viewerIsAdmin = false): Promise<Record<string, boolean>> {
  const map: Record<string, boolean> = {}
  for (const def of DEFAULT_FEATURE_FLAGS) {
    map[def.key] = Boolean(def.enabled) && (!def.adminOnly || viewerIsAdmin)
  }
  try {
    const rows = await db.select().from(featureFlags)
    for (const r of rows) {
      const isEnabled = Boolean(r.enabled)
      const isAdminOnly = Boolean(r.adminOnly)
      map[r.key] = isEnabled && (!isAdminOnly || viewerIsAdmin)
    }
  } catch {
    // Se a tabela ainda não existir no SQLite local, usa os defaults
  }
  return map
}

export async function getUserOrThrow(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!user) {
    notFound(`Usuário não encontrado`)
  }
  return user
}

export async function getHouseholdVisibility(userId: string): Promise<{
  familyId: string | null
  memberIds: string[]
  partnerIds: string[]
}> {
  const user = await getUserOrThrow(userId)
  const familyId = user.familyId ?? null
  if (!familyId) {
    return { familyId: null, memberIds: [userId], partnerIds: [] }
  }

  const members = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.familyId, familyId))

  const memberIds = members.map((m) => m.id)
  if (!memberIds.includes(userId)) {
    memberIds.push(userId)
  }
  const partnerIds = memberIds.filter((id) => id !== userId)

  return {
    familyId,
    memberIds,
    partnerIds,
  }
}

export async function assertUserBelongsToFamily(userId: string, familyId: string) {
  const user = await getUserOrThrow(userId)
  if (!user.familyId || user.familyId !== familyId) {
    badRequest('Família inválida ou você não pertence a ela')
  }
}

export async function assertPersonInSameHousehold(ownerId: string, personId: string) {
  if (ownerId === personId) return
  const owner = await getUserOrThrow(ownerId)
  const person = await getUserOrThrow(personId)
  if (!owner.familyId || !person.familyId || owner.familyId !== person.familyId) {
    badRequest('A pessoa deve ser você ou um membro da mesma família')
  }
}

export async function getPublicUsersMap(userIds: string[]): Promise<Map<string, PublicUser>> {
  const map = new Map<string, PublicUser>()
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)))
  if (uniqueIds.length === 0) return map

  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(inArray(users.id, uniqueIds))

  for (const r of rows) {
    const pub = toPublicUser(r)
    if (pub) map.set(r.id, pub)
  }
  return map
}

const lastAccessMemoryCache = new Map<string, number>()

export async function touchUserLastAccess(
  userId: string,
  knownLastAccessIso?: string | null,
  minIntervalMs = 2 * 60 * 1000,
): Promise<string | null> {
  const nowMs = Date.now()
  const cachedMs = lastAccessMemoryCache.get(userId) ?? 0
  const dbMs = knownLastAccessIso ? Date.parse(knownLastAccessIso) : 0
  const latestKnownMs = Math.max(cachedMs, Number.isFinite(dbMs) ? dbMs : 0)

  if (latestKnownMs > 0 && nowMs - latestKnownMs < minIntervalMs) {
    return knownLastAccessIso ?? new Date(latestKnownMs).toISOString()
  }

  const nowIso = new Date(nowMs).toISOString()
  lastAccessMemoryCache.set(userId, nowMs)
  try {
    await db.update(users).set({ lastAccessAt: nowIso }).where(eq(users.id, userId))
    return nowIso
  } catch {
    return knownLastAccessIso ?? null
  }
}

export async function getUserProfileResponse(userId: string) {
  const user = await getUserOrThrow(userId)
  const effectiveLastAccessAt = await touchUserLastAccess(userId, user.lastAccessAt, 60 * 1000)
  const hasPremiumAccess = Boolean(user.isPremium || user.isAdmin)

  let familyObj: { id: string; name: string; shareOverview: boolean } | null = null
  let partnerObj: { id: string; email: string; name: string | null } | null = null

  if (hasPremiumAccess && user.familyId) {
    const [fam] = await db
      .select()
      .from(families)
      .where(eq(families.id, user.familyId))
      .limit(1)
    if (fam) {
      familyObj = {
        id: fam.id,
        name: fam.name,
        shareOverview: Boolean(fam.shareOverview),
      }
      const members = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.familyId, fam.id))
      const other = members.find((m) => m.id !== userId)
      if (other) {
        partnerObj = {
          id: other.id,
          email: other.email,
          name: other.name ?? null,
        }
      }
    }
  }

  const features = await getSystemFeatureFlagsMap(Boolean(user.isAdmin))
  const hiddenModules = parseHiddenModules(user.hiddenModulesJson)

  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    isPremium: Boolean(user.isPremium),
    invoiceAnalysisEnabled: Boolean(user.invoiceAnalysisEnabled),
    telegramEnabled: Boolean(user.telegramEnabled),
    telegramConnected: Boolean(user.telegramChatId),
    isAdmin: Boolean(user.isAdmin),
    soloMode: Boolean(user.soloMode),
    onboardingCompletedAt: user.onboardingCompletedAt ?? null,
    features,
    hiddenModules,
    lastAccessAt: effectiveLastAccessAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    family: familyObj,
    partner: partnerObj,
  }
}

export async function assertPremiumUser(userId: string) {
  const user = await getUserOrThrow(userId)
  await touchUserLastAccess(userId, user.lastAccessAt, 3 * 60 * 1000)
  if (!user.isPremium && !user.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Recurso disponível apenas para usuários Premium.',
      data: { message: 'Recurso disponível apenas para usuários Premium.' },
    })
  }
  return user
}

export async function assertFeatureFlagEnabled(
  key: string,
  label = 'Este módulo',
  viewerUserId?: string,
) {
  let viewerIsAdmin = false
  if (viewerUserId) {
    const u = await getUserOrThrow(viewerUserId)
    viewerIsAdmin = Boolean(u.isAdmin)
  }
  const features = await getSystemFeatureFlagsMap(viewerIsAdmin)
  if (features[key] === false) {
    throw createError({
      statusCode: 403,
      statusMessage: `${label} está bloqueado no momento.`,
      data: { message: `${label} está bloqueado no momento.` },
    })
  }
}

export async function assertInvoiceAnalysisEnabled(userId: string) {
  await assertFeatureFlagEnabled('invoices', 'O módulo de Análise de Faturas', userId)
  const user = await getUserOrThrow(userId)
  if (!user.invoiceAnalysisEnabled && !user.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'A funcionalidade de Análise de Faturas não está habilitada para este usuário.',
      data: { message: 'A funcionalidade de Análise de Faturas não está habilitada para este usuário.' },
    })
  }
  return user
}

export async function assertTelegramFeatureEnabled(userId: string) {
  await assertFeatureFlagEnabled('telegram', 'O módulo de Avisos no Telegram', userId)
  const user = await getUserOrThrow(userId)
  if (!user.telegramEnabled && !user.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'A funcionalidade de Avisos no Telegram não está habilitada para este usuário.',
      data: { message: 'A funcionalidade de Avisos no Telegram não está habilitada para este usuário.' },
    })
  }
  return user
}

export async function assertAdminUser(userId: string) {
  const user = await getUserOrThrow(userId)
  if (!user.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Acesso restrito a administradores.',
      data: { message: 'Acesso restrito a administradores.' },
    })
  }
  return user
}
