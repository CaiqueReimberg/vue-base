import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, gte, inArray, or } from 'drizzle-orm'
import { db } from '../database'
import { choreCompletions, householdChores } from '../database/schema'
import { badRequest, notFound } from './auth'
import {
  assertFeatureFlagEnabled,
  getHouseholdVisibility,
  getPublicUsersMap,
} from './household'
import { getBrazilTodayParts } from './telegram'

export const CHORE_CATEGORIES = [
  'cozinha',
  'banheiro',
  'quartos_sala',
  'lavanderia',
  'externo_pets',
  'geral',
] as const

export type ChoreCategory = (typeof CHORE_CATEGORIES)[number]

export const CHORE_FREQUENCIES = [
  'once',
  'daily',
  'weekly',
  'biweekly',
  'monthly',
] as const

export type ChoreFrequency = (typeof CHORE_FREQUENCIES)[number]

const CHORE_CATEGORY_RULES: Array<{ category: ChoreCategory; keywords: string[] }> = [
  {
    category: 'cozinha',
    keywords: [
      'louça',
      'louca',
      'fogão',
      'fogao',
      'geladeira',
      'pia',
      'cozinha',
      'forno',
      'lixo orgânico',
      'airfryer',
      'armário',
      'despensa',
    ],
  },
  {
    category: 'banheiro',
    keywords: [
      'banheiro',
      'box',
      'vaso',
      'espelho',
      'toalha',
      'ralo',
      'lavabo',
    ],
  },
  {
    category: 'lavanderia',
    keywords: [
      'roupa',
      'lavar roupa',
      'estender',
      'dobrar',
      'passar roupa',
      'lençol',
      'lencol',
      'cama',
      'máquina de lavar',
      'varal',
      'lavanderia',
    ],
  },
  {
    category: 'quartos_sala',
    keywords: [
      'quarto',
      'sala',
      'aspirar',
      'varrer',
      'passar pano',
      'sofá',
      'sofa',
      'pó',
      'cortina',
      'tapete',
      'colchão',
      'janela',
    ],
  },
  {
    category: 'externo_pets',
    keywords: [
      'planta',
      'regar',
      'jardim',
      'quintal',
      'varanda',
      'garagem',
      'pet',
      'cachorro',
      'gato',
      'ração',
      'racao',
      'caixa de areia',
      'passear',
      'lixo',
    ],
  },
]

const STARTER_CHORES: Array<{
  title: string
  category: ChoreCategory
  frequency: ChoreFrequency
}> = [
  { title: 'Tirar o lixo da casa', category: 'externo_pets', frequency: 'daily' },
  { title: 'Lavar a louça do jantar', category: 'cozinha', frequency: 'daily' },
  { title: 'Trocar roupa de cama e toalhas', category: 'lavanderia', frequency: 'weekly' },
  { title: 'Limpar banheiros', category: 'banheiro', frequency: 'weekly' },
  { title: 'Aspirar e passar pano na casa', category: 'quartos_sala', frequency: 'weekly' },
  { title: 'Lavar e dobrar roupas', category: 'lavanderia', frequency: 'weekly' },
  { title: 'Organizar e limpar geladeira', category: 'cozinha', frequency: 'biweekly' },
  { title: 'Regar as plantas', category: 'externo_pets', frequency: 'weekly' },
]

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function detectChoreCategory(title: string): ChoreCategory {
  const norm = normalizeText(title)
  for (const rule of CHORE_CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (norm.includes(normalizeText(kw))) {
        return rule.category
      }
    }
  }
  return 'geral'
}

function isValidIsoDate(val: string | undefined | null): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val))
}

function diffDaysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number)
  const [ty, tm, td] = toIso.split('-').map(Number)
  const fromUtc = Date.UTC(fy, fm - 1, fd)
  const toUtc = Date.UTC(ty, tm - 1, td)
  return Math.round((toUtc - fromUtc) / 86400000)
}

function advanceIsoDate(baseIso: string, frequency: ChoreFrequency): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (frequency === 'daily') {
    dt.setUTCDate(dt.getUTCDate() + 1)
  } else if (frequency === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7)
  } else if (frequency === 'biweekly') {
    dt.setUTCDate(dt.getUTCDate() + 14)
  } else if (frequency === 'monthly') {
    dt.setUTCMonth(dt.getUTCMonth() + 1)
  }
  return dt.toISOString().slice(0, 10)
}

export async function assertChoresEnabled(userId: string) {
  await assertFeatureFlagEnabled('chores', 'Afazeres da Casa', userId)
}

function buildChoreVisibilityWhere(
  userId: string,
  visibility: { memberIds: string[]; familyId: string | null },
) {
  if (visibility.memberIds.length <= 1) {
    return eq(householdChores.userId, userId)
  }
  return or(
    eq(householdChores.userId, userId),
    and(
      inArray(householdChores.userId, visibility.memberIds),
      eq(householdChores.isShared, true),
    ),
  )!
}

export async function getChoresResponse(userId: string) {
  await assertChoresEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr, referenceMonth } = getBrazilTodayParts()

  const rows = await db
    .select()
    .from(householdChores)
    .where(buildChoreVisibilityWhere(userId, visibility))
    .orderBy(asc(householdChores.completed), asc(householdChores.nextDueDate), desc(householdChores.createdAt))

  const allUserIds = new Set<string>(visibility.memberIds)
  for (const r of rows) {
    allUserIds.add(r.userId)
    if (r.assignedUserId) allUserIds.add(r.assignedUserId)
    if (r.lastCompletedByUserId) allUserIds.add(r.lastCompletedByUserId)
  }
  const usersMap = await getPublicUsersMap(Array.from(allUserIds))

  const items = rows.map((r) => {
    const daysUntilDue = diffDaysBetween(todayStr, r.nextDueDate)
    const isCompleted = Boolean(r.completed)
    const assigned = r.assignedUserId ? usersMap.get(r.assignedUserId) ?? null : null
    const lastBy = r.lastCompletedByUserId ? usersMap.get(r.lastCompletedByUserId) ?? null : null
    const owner = usersMap.get(r.userId) ?? null

    return {
      id: r.id,
      title: r.title,
      category: (CHORE_CATEGORIES.includes(r.category as ChoreCategory)
        ? r.category
        : 'geral') as ChoreCategory,
      frequency: (CHORE_FREQUENCIES.includes(r.frequency as ChoreFrequency)
        ? r.frequency
        : 'weekly') as ChoreFrequency,
      nextDueDate: r.nextDueDate,
      daysUntilDue,
      isOverdue: !isCompleted && daysUntilDue < 0,
      isDueToday: !isCompleted && daysUntilDue === 0,
      assignedUserId: r.assignedUserId ?? null,
      assignedUserName: assigned ? assigned.name || assigned.email.split('@')[0] : null,
      autoRotate: Boolean(r.autoRotate),
      isShared: Boolean(r.isShared),
      completed: isCompleted,
      lastCompletedAt: r.lastCompletedAt ?? null,
      lastCompletedByName: lastBy ? lastBy.name || lastBy.email.split('@')[0] : null,
      completedCount: Number(r.completedCount || 0),
      notes: r.notes ?? null,
      isOwn: r.userId === userId,
      ownerName: owner ? owner.name || owner.email.split('@')[0] : null,
      createdAt: r.createdAt,
    }
  })

  // Equilíbrio do mês atual entre os membros da casa
  const monthStart = `${referenceMonth}-01`
  const completions = await db
    .select()
    .from(choreCompletions)
    .where(
      and(
        inArray(choreCompletions.completedByUserId, visibility.memberIds),
        gte(choreCompletions.completedDate, monthStart),
      ),
    )

  const countsByMember = new Map<string, number>()
  for (const memberId of visibility.memberIds) {
    countsByMember.set(memberId, 0)
  }
  for (const c of completions) {
    countsByMember.set(c.completedByUserId, (countsByMember.get(c.completedByUserId) || 0) + 1)
  }

  const totalMonthCompletions = completions.length
  const memberStats = visibility.memberIds.map((mId) => {
    const u = usersMap.get(mId)
    const count = countsByMember.get(mId) || 0
    return {
      userId: mId,
      name: u ? u.name || u.email.split('@')[0] : 'Membro',
      isMe: mId === userId,
      count,
      percentage:
        totalMonthCompletions > 0 ? Math.round((count / totalMonthCompletions) * 100) : 0,
    }
  })

  const activeNormalized = new Set(
    items.filter((i) => !i.completed).map((i) => normalizeText(i.title)),
  )
  const starterSuggestions = STARTER_CHORES.filter(
    (s) => !activeNormalized.has(normalizeText(s.title)),
  ).slice(0, 6)

  const householdMembers = visibility.memberIds.map((mId) => {
    const u = usersMap.get(mId)
    return {
      id: mId,
      name: u ? u.name || u.email.split('@')[0] : 'Membro',
      isMe: mId === userId,
    }
  })

  return {
    todayDate: todayStr,
    hasPartner: visibility.partnerIds.length > 0,
    householdMembers,
    items,
    coupleBalance: {
      referenceMonth,
      totalCompleted: totalMonthCompletions,
      members: memberStats,
    },
    starterSuggestions,
  }
}

export async function createChore(
  userId: string,
  payload: {
    title?: string
    category?: string
    frequency?: string
    nextDueDate?: string
    assignedUserId?: string | null
    autoRotate?: boolean
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertChoresEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr } = getBrazilTodayParts()

  const title = (payload.title || '').trim()
  if (!title || title.length > 140) {
    badRequest('Informe o nome da tarefa (até 140 caracteres).')
  }

  const category: ChoreCategory = CHORE_CATEGORIES.includes(payload.category as ChoreCategory)
    ? (payload.category as ChoreCategory)
    : detectChoreCategory(title)

  const frequency: ChoreFrequency = CHORE_FREQUENCIES.includes(payload.frequency as ChoreFrequency)
    ? (payload.frequency as ChoreFrequency)
    : 'weekly'

  const nextDueDate = isValidIsoDate(payload.nextDueDate) ? payload.nextDueDate : todayStr

  let assignedUserId: string | null = null
  if (payload.assignedUserId && visibility.memberIds.includes(payload.assignedUserId)) {
    assignedUserId = payload.assignedUserId
  }

  const isShared =
    typeof payload.isShared === 'boolean'
      ? payload.isShared
      : visibility.partnerIds.length > 0

  const autoRotate = Boolean(payload.autoRotate && isShared && visibility.partnerIds.length > 0)
  const notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  const now = new Date().toISOString()

  await db.insert(householdChores).values({
    id: randomUUID(),
    title,
    category,
    frequency,
    nextDueDate,
    assignedUserId,
    autoRotate,
    isShared,
    completed: false,
    lastCompletedAt: null,
    lastCompletedByUserId: null,
    completedCount: 0,
    notes,
    userId,
    familyId: visibility.familyId,
    createdAt: now,
    updatedAt: now,
  })

  return getChoresResponse(userId)
}

export async function updateChore(
  userId: string,
  choreId: string,
  payload: {
    title?: string
    category?: string
    frequency?: string
    nextDueDate?: string
    assignedUserId?: string | null
    autoRotate?: boolean
    isShared?: boolean
    completed?: boolean
    notes?: string | null
  },
) {
  await assertChoresEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(householdChores)
    .where(and(eq(householdChores.id, choreId), buildChoreVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Tarefa não encontrada.')
  }

  const now = new Date().toISOString()
  const updates: Partial<typeof householdChores.$inferInsert> = {
    updatedAt: now,
  }

  if (payload.title !== undefined) {
    const clean = payload.title.trim()
    if (!clean || clean.length > 140) badRequest('Nome inválido.')
    updates.title = clean
  }
  if (payload.category !== undefined && CHORE_CATEGORIES.includes(payload.category as ChoreCategory)) {
    updates.category = payload.category
  }
  if (payload.frequency !== undefined && CHORE_FREQUENCIES.includes(payload.frequency as ChoreFrequency)) {
    updates.frequency = payload.frequency
  }
  if (payload.nextDueDate !== undefined && isValidIsoDate(payload.nextDueDate)) {
    updates.nextDueDate = payload.nextDueDate
  }
  if (payload.assignedUserId !== undefined) {
    updates.assignedUserId =
      payload.assignedUserId && visibility.memberIds.includes(payload.assignedUserId)
        ? payload.assignedUserId
        : null
  }
  if (typeof payload.autoRotate === 'boolean') {
    updates.autoRotate = payload.autoRotate && visibility.partnerIds.length > 0
  }
  if (typeof payload.isShared === 'boolean') {
    updates.isShared = payload.isShared
  }
  if (typeof payload.completed === 'boolean') {
    updates.completed = payload.completed
  }
  if (payload.notes !== undefined) {
    updates.notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  }

  await db.update(householdChores).set(updates).where(eq(householdChores.id, choreId))
  return getChoresResponse(userId)
}

export async function completeChore(userId: string, choreId: string) {
  await assertChoresEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr } = getBrazilTodayParts()

  const [existing] = await db
    .select()
    .from(householdChores)
    .where(and(eq(householdChores.id, choreId), buildChoreVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Tarefa não encontrada.')
  }

  const now = new Date().toISOString()
  const freq = (CHORE_FREQUENCIES.includes(existing.frequency as ChoreFrequency)
    ? existing.frequency
    : 'weekly') as ChoreFrequency

  await db.insert(choreCompletions).values({
    id: randomUUID(),
    choreId: existing.id,
    completedByUserId: userId,
    completedDate: todayStr,
    familyId: visibility.familyId,
    createdAt: now,
  })

  if (freq === 'once') {
    await db
      .update(householdChores)
      .set({
        completed: true,
        lastCompletedAt: now,
        lastCompletedByUserId: userId,
        completedCount: Number(existing.completedCount || 0) + 1,
        updatedAt: now,
      })
      .where(eq(householdChores.id, existing.id))
  } else {
    // Se estava atrasada, conta o próximo ciclo a partir de hoje para não continuar atrasada
    const baseDate = existing.nextDueDate > todayStr ? existing.nextDueDate : todayStr
    const nextDate = advanceIsoDate(baseDate, freq)

    let nextAssignee = existing.assignedUserId
    if (Boolean(existing.autoRotate) && visibility.partnerIds.length > 0) {
      const otherId = visibility.partnerIds[0] ?? null
      nextAssignee = userId === otherId ? userId : otherId
    }

    await db
      .update(householdChores)
      .set({
        completed: false,
        nextDueDate: nextDate,
        assignedUserId: nextAssignee,
        lastCompletedAt: now,
        lastCompletedByUserId: userId,
        completedCount: Number(existing.completedCount || 0) + 1,
        updatedAt: now,
      })
      .where(eq(householdChores.id, existing.id))
  }

  return getChoresResponse(userId)
}

export async function deleteChore(userId: string, choreId: string) {
  await assertChoresEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(householdChores)
    .where(and(eq(householdChores.id, choreId), buildChoreVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Tarefa não encontrada.')
  }

  await db.delete(householdChores).where(eq(householdChores.id, choreId))
  return getChoresResponse(userId)
}
