import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm'
import { db } from '../database'
import { mealPlanEntries, shoppingItems } from '../database/schema'
import { badRequest, notFound } from './auth'
import {
  assertFeatureFlagEnabled,
  getHouseholdVisibility,
  getPublicUsersMap,
  getSystemFeatureFlagsMap,
  getUserOrThrow,
} from './household'
import { detectShoppingCategory, parseQuickShoppingInput } from './shopping'
import { getBrazilTodayParts } from './telegram'

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export type MealSlot = (typeof MEAL_SLOTS)[number]

const SLOT_SORT_ORDER: Record<MealSlot, number> = {
  breakfast: 1,
  lunch: 2,
  snack: 3,
  dinner: 4,
}

const DAY_LABELS: Array<{ shortLabel: string; fullLabel: string }> = [
  { shortLabel: 'Seg', fullLabel: 'Segunda' },
  { shortLabel: 'Ter', fullLabel: 'Terça' },
  { shortLabel: 'Qua', fullLabel: 'Quarta' },
  { shortLabel: 'Qui', fullLabel: 'Quinta' },
  { shortLabel: 'Sex', fullLabel: 'Sexta' },
  { shortLabel: 'Sáb', fullLabel: 'Sábado' },
  { shortLabel: 'Dom', fullLabel: 'Domingo' },
]

const STARTER_DISHES: Array<{
  title: string
  slot: MealSlot
  ingredients: string
}> = [
  {
    title: 'Strogonoff de frango com arroz',
    slot: 'dinner',
    ingredients: '600g peito de frango, 1 cx creme de leite, extrato de tomate, batata palha, arroz',
  },
  {
    title: 'Filé de tilápia grelhado com legumes',
    slot: 'lunch',
    ingredients: '500g filé de tilápia, 1 brócolis, 2 cenouras, limão, azeite',
  },
  {
    title: 'Macarrão à bolonhesa',
    slot: 'dinner',
    ingredients: '1 pct macarrão, 500g carne moída, 2 sachês molho de tomate, queijo parmesão',
  },
  {
    title: 'Omelete caprese com salada verde',
    slot: 'dinner',
    ingredients: '6 ovos, queijo mussarela, tomate, alface, rúcula',
  },
  {
    title: 'Rap10 de frango desfiado e requeijão',
    slot: 'dinner',
    ingredients: '1 pct rap10, 400g peito de frango, 1 copo requeijão, milho, alface',
  },
  {
    title: 'Escondidinho de carne moída',
    slot: 'lunch',
    ingredients: '500g patinho moído, 1 kg batata, 200ml leite, manteiga, queijo mussarela',
  },
  {
    title: 'Tapioca com ovos mexidos e fruta',
    slot: 'breakfast',
    ingredients: '1 pct tapioca, ovos, requeijão, mamão, café',
  },
  {
    title: 'Noite de hambúrguer caseiro',
    slot: 'dinner',
    ingredients: '400g acém moído, pão de hambúrguer, queijo prato, bacon, alface, tomate',
  },
]

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isValidIsoDate(val: string | undefined | null): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val))
}

export function normalizeToWeekMonday(isoOrEmpty?: string | null): string {
  const base = isValidIsoDate(isoOrEmpty) ? isoOrEmpty : getBrazilTodayParts().dateStr
  const [y, m, d] = base.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  // getUTCDay(): 0 = Dom, 1 = Seg .. 6 = Sáb -> converte para 0 = Seg .. 6 = Dom
  const dayOffset = (dt.getUTCDay() + 6) % 7
  dt.setUTCDate(dt.getUTCDate() - dayOffset)
  return dt.toISOString().slice(0, 10)
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + deltaDays)
  return dt.toISOString().slice(0, 10)
}

function formatDayMonth(isoDate: string): string {
  const [, m, d] = isoDate.split('-')
  return `${d}/${m}`
}

export async function assertMealPlanEnabled(userId: string) {
  await assertFeatureFlagEnabled('meal_plan', 'Cardápio da Semana', userId)
}

function buildMealVisibilityWhere(
  userId: string,
  visibility: { memberIds: string[]; familyId: string | null },
) {
  if (visibility.memberIds.length <= 1) {
    return eq(mealPlanEntries.userId, userId)
  }
  return or(
    eq(mealPlanEntries.userId, userId),
    and(
      inArray(mealPlanEntries.userId, visibility.memberIds),
      eq(mealPlanEntries.isShared, true),
    ),
  )!
}

export async function getMealPlanResponse(userId: string, rawWeekStart?: string | null) {
  await assertMealPlanEnabled(userId)
  const user = await getUserOrThrow(userId)
  const flags = await getSystemFeatureFlagsMap(Boolean(user.isAdmin))
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr } = getBrazilTodayParts()

  const weekStart = normalizeToWeekMonday(rawWeekStart)
  const weekEnd = addDaysIso(weekStart, 6)
  const prevWeekStart = addDaysIso(weekStart, -7)
  const nextWeekStart = addDaysIso(weekStart, 7)
  const currentWeekStart = normalizeToWeekMonday(todayStr)

  const rows = await db
    .select()
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.weekStart, weekStart), buildMealVisibilityWhere(userId, visibility)))
    .orderBy(asc(mealPlanEntries.dayOfWeek), asc(mealPlanEntries.createdAt))

  // Busca pratos anteriores recentes para sugerir com 1 clique
  const recentRows = await db
    .select()
    .from(mealPlanEntries)
    .where(buildMealVisibilityWhere(userId, visibility))
    .orderBy(desc(mealPlanEntries.updatedAt))
    .limit(40)

  const allUserIds = new Set<string>(visibility.memberIds)
  for (const r of rows) {
    allUserIds.add(r.userId)
    if (r.cookUserId) allUserIds.add(r.cookUserId)
  }
  const usersMap = await getPublicUsersMap(Array.from(allUserIds))

  const mappedEntries = rows
    .map((r) => {
      const slot: MealSlot = MEAL_SLOTS.includes(r.slot as MealSlot)
        ? (r.slot as MealSlot)
        : 'dinner'
      const cook = r.cookUserId ? usersMap.get(r.cookUserId) ?? null : null
      const owner = usersMap.get(r.userId) ?? null
      const ingredientsList = splitIngredients(r.ingredients)

      return {
        id: r.id,
        weekStart: r.weekStart,
        dayOfWeek: Math.max(0, Math.min(6, Number(r.dayOfWeek || 0))),
        slot,
        title: r.title,
        ingredients: r.ingredients ?? null,
        ingredientsCount: ingredientsList.length,
        cookUserId: r.cookUserId ?? null,
        cookUserName: cook ? cook.name || cook.email.split('@')[0] : null,
        isShared: Boolean(r.isShared),
        notes: r.notes ?? null,
        isOwn: r.userId === userId,
        ownerName: owner ? owner.name || owner.email.split('@')[0] : null,
      }
    })
    .sort((a, b) => {
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek
      return SLOT_SORT_ORDER[a.slot] - SLOT_SORT_ORDER[b.slot]
    })

  const days = DAY_LABELS.map((lbl, idx) => {
    const isoDate = addDaysIso(weekStart, idx)
    return {
      dayOfWeek: idx,
      isoDate,
      dayMonth: formatDayMonth(isoDate),
      shortLabel: lbl.shortLabel,
      fullLabel: lbl.fullLabel,
      isToday: isoDate === todayStr,
      entries: mappedEntries.filter((e) => e.dayOfWeek === idx),
    }
  })

  // Monta sugestões frequentes + sugestões iniciais sem repetição
  const seenDishKeys = new Set<string>()
  const frequentDishes: Array<{ title: string; slot: MealSlot; ingredients: string }> = []

  for (const r of recentRows) {
    const key = normalizeKey(r.title)
    if (!key || seenDishKeys.has(key)) continue
    seenDishKeys.add(key)
    frequentDishes.push({
      title: r.title,
      slot: MEAL_SLOTS.includes(r.slot as MealSlot) ? (r.slot as MealSlot) : 'dinner',
      ingredients: r.ingredients ?? '',
    })
    if (frequentDishes.length >= 10) break
  }

  for (const starter of STARTER_DISHES) {
    if (frequentDishes.length >= 10) break
    const key = normalizeKey(starter.title)
    if (seenDishKeys.has(key)) continue
    seenDishKeys.add(key)
    frequentDishes.push(starter)
  }

  const householdMembers = visibility.memberIds.map((mId) => {
    const u = usersMap.get(mId)
    return {
      id: mId,
      name: u ? u.name || u.email.split('@')[0] : 'Membro',
      isMe: mId === userId,
    }
  })

  const totalIngredientsCount = mappedEntries.reduce((acc, e) => acc + e.ingredientsCount, 0)

  return {
    weekStart,
    weekEnd,
    prevWeekStart,
    nextWeekStart,
    currentWeekStart,
    isCurrentWeek: weekStart === currentWeekStart,
    todayDate: todayStr,
    hasPartner: visibility.partnerIds.length > 0,
    shoppingModuleEnabled: flags.shopping_list !== false,
    householdMembers,
    days,
    totalMeals: mappedEntries.length,
    totalIngredientsCount,
    frequentDishes,
  }
}

function splitIngredients(raw: string | null | undefined): string[] {
  if (!raw) return []
  return raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 120)
}

export async function createMealPlanEntry(
  userId: string,
  payload: {
    weekStart?: string
    dayOfWeek?: number
    slot?: string
    title?: string
    ingredients?: string | null
    cookUserId?: string | null
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertMealPlanEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const title = (payload.title || '').trim()
  if (!title || title.length > 140) {
    badRequest('Informe o prato ou refeição (até 140 caracteres).')
  }

  const weekStart = normalizeToWeekMonday(payload.weekStart)
  const dayNum = Number(payload.dayOfWeek)
  const dayOfWeek = Number.isInteger(dayNum) && dayNum >= 0 && dayNum <= 6 ? dayNum : 0
  const slot: MealSlot = MEAL_SLOTS.includes(payload.slot as MealSlot)
    ? (payload.slot as MealSlot)
    : 'dinner'

  const ingredients = payload.ingredients ? payload.ingredients.trim().slice(0, 600) : null
  const cookUserId =
    payload.cookUserId && visibility.memberIds.includes(payload.cookUserId)
      ? payload.cookUserId
      : null
  const isShared =
    typeof payload.isShared === 'boolean'
      ? payload.isShared
      : visibility.partnerIds.length > 0
  const notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  const now = new Date().toISOString()

  await db.insert(mealPlanEntries).values({
    id: randomUUID(),
    weekStart,
    dayOfWeek,
    slot,
    title,
    ingredients,
    cookUserId,
    isShared,
    notes,
    userId,
    familyId: visibility.familyId,
    createdAt: now,
    updatedAt: now,
  })

  return getMealPlanResponse(userId, weekStart)
}

export async function updateMealPlanEntry(
  userId: string,
  entryId: string,
  payload: {
    dayOfWeek?: number
    slot?: string
    title?: string
    ingredients?: string | null
    cookUserId?: string | null
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertMealPlanEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.id, entryId), buildMealVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Refeição não encontrada no cardápio.')
  }

  const now = new Date().toISOString()
  const updates: Partial<typeof mealPlanEntries.$inferInsert> = {
    updatedAt: now,
  }

  if (payload.title !== undefined) {
    const clean = payload.title.trim()
    if (!clean || clean.length > 140) badRequest('Prato inválido.')
    updates.title = clean
  }
  if (payload.dayOfWeek !== undefined) {
    const dayNum = Number(payload.dayOfWeek)
    if (Number.isInteger(dayNum) && dayNum >= 0 && dayNum <= 6) {
      updates.dayOfWeek = dayNum
    }
  }
  if (payload.slot !== undefined && MEAL_SLOTS.includes(payload.slot as MealSlot)) {
    updates.slot = payload.slot
  }
  if (payload.ingredients !== undefined) {
    updates.ingredients = payload.ingredients ? payload.ingredients.trim().slice(0, 600) : null
  }
  if (payload.cookUserId !== undefined) {
    updates.cookUserId =
      payload.cookUserId && visibility.memberIds.includes(payload.cookUserId)
        ? payload.cookUserId
        : null
  }
  if (typeof payload.isShared === 'boolean') {
    updates.isShared = payload.isShared
  }
  if (payload.notes !== undefined) {
    updates.notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  }

  await db.update(mealPlanEntries).set(updates).where(eq(mealPlanEntries.id, entryId))
  return getMealPlanResponse(userId, existing.weekStart)
}

export async function deleteMealPlanEntry(userId: string, entryId: string) {
  await assertMealPlanEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.id, entryId), buildMealVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Refeição não encontrada no cardápio.')
  }

  await db.delete(mealPlanEntries).where(eq(mealPlanEntries.id, entryId))
  return getMealPlanResponse(userId, existing.weekStart)
}

export async function copyPreviousWeekMeals(userId: string, rawTargetWeekStart?: string) {
  await assertMealPlanEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const targetWeekStart = normalizeToWeekMonday(rawTargetWeekStart)
  const prevWeekStart = addDaysIso(targetWeekStart, -7)

  const prevRows = await db
    .select()
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.weekStart, prevWeekStart), buildMealVisibilityWhere(userId, visibility)))

  if (prevRows.length === 0) {
    badRequest('A semana anterior não possui refeições cadastradas para copiar.')
  }

  const currentRows = await db
    .select()
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.weekStart, targetWeekStart), buildMealVisibilityWhere(userId, visibility)))

  const existingKeys = new Set(
    currentRows.map((r) => `${r.dayOfWeek}:${r.slot}:${normalizeKey(r.title)}`),
  )

  const now = new Date().toISOString()
  let copiedCount = 0

  for (const r of prevRows) {
    const key = `${r.dayOfWeek}:${r.slot}:${normalizeKey(r.title)}`
    if (existingKeys.has(key)) continue
    existingKeys.add(key)

    await db.insert(mealPlanEntries).values({
      id: randomUUID(),
      weekStart: targetWeekStart,
      dayOfWeek: r.dayOfWeek,
      slot: r.slot,
      title: r.title,
      ingredients: r.ingredients,
      cookUserId: r.cookUserId,
      isShared: Boolean(r.isShared),
      notes: r.notes,
      userId,
      familyId: visibility.familyId,
      createdAt: now,
      updatedAt: now,
    })
    copiedCount++
  }

  const state = await getMealPlanResponse(userId, targetWeekStart)
  return {
    ...state,
    copiedCount,
  }
}

export async function sendMealsToShoppingList(
  userId: string,
  payload: {
    weekStart?: string
    entryId?: string
  },
) {
  await assertMealPlanEnabled(userId)
  await assertFeatureFlagEnabled('shopping_list', 'Lista de Compras (Casa)', userId)
  const visibility = await getHouseholdVisibility(userId)

  let targetEntries: Array<typeof mealPlanEntries.$inferSelect> = []
  if (payload.entryId) {
    const [single] = await db
      .select()
      .from(mealPlanEntries)
      .where(and(eq(mealPlanEntries.id, payload.entryId), buildMealVisibilityWhere(userId, visibility)))
      .limit(1)
    if (!single) notFound('Refeição não encontrada.')
    targetEntries = [single]
  } else {
    const weekStart = normalizeToWeekMonday(payload.weekStart)
    targetEntries = await db
      .select()
      .from(mealPlanEntries)
      .where(and(eq(mealPlanEntries.weekStart, weekStart), buildMealVisibilityWhere(userId, visibility)))
  }

  const rawItems: Array<{ rawText: string; isShared: boolean; dishTitle: string }> = []
  for (const entry of targetEntries) {
    const parts = splitIngredients(entry.ingredients)
    for (const part of parts) {
      rawItems.push({
        rawText: part,
        isShared: Boolean(entry.isShared),
        dishTitle: entry.title,
      })
    }
  }

  if (rawItems.length === 0) {
    badRequest('Nenhum ingrediente informado nas refeições selecionadas.')
  }

  // Busca itens pendentes na lista para evitar duplicatas
  const shoppingVisibilityWhere =
    visibility.memberIds.length <= 1
      ? eq(shoppingItems.userId, userId)
      : or(
          eq(shoppingItems.userId, userId),
          and(
            inArray(shoppingItems.userId, visibility.memberIds),
            eq(shoppingItems.isShared, true),
          ),
        )!

  const existingOpen = await db
    .select()
    .from(shoppingItems)
    .where(and(shoppingVisibilityWhere, eq(shoppingItems.checked, false)))

  const openByNorm = new Map<string, typeof shoppingItems.$inferSelect>()
  for (const openItem of existingOpen) {
    openByNorm.set(`${Boolean(openItem.isShared)}:${normalizeKey(openItem.name)}`, openItem)
  }

  const now = new Date().toISOString()
  let addedCount = 0
  let updatedCount = 0

  for (const candidate of rawItems) {
    const parsed = parseQuickShoppingInput(candidate.rawText)
    const cleanName = parsed.name.trim()
    if (!cleanName) continue
    const mapKey = `${candidate.isShared}:${normalizeKey(cleanName)}`
    const existing = openByNorm.get(mapKey)

    if (existing) {
      if (parsed.inferredQuantity && !existing.quantity) {
        await db
          .update(shoppingItems)
          .set({ quantity: parsed.inferredQuantity, updatedAt: now })
          .where(eq(shoppingItems.id, existing.id))
      }
      updatedCount++
    } else {
      const id = randomUUID()
      const category = detectShoppingCategory(cleanName)
      const inserted = {
        id,
        name: cleanName,
        category,
        quantity: parsed.inferredQuantity,
        estimatedPrice: null,
        checked: false,
        checkedAt: null,
        isShared: candidate.isShared,
        notes: `Cardápio: ${candidate.dishTitle}`.slice(0, 240),
        userId,
        familyId: visibility.familyId,
        createdAt: now,
        updatedAt: now,
      }
      await db.insert(shoppingItems).values(inserted)
      openByNorm.set(mapKey, inserted)
      addedCount++
    }
  }

  return {
    addedCount,
    updatedCount,
    totalProcessed: addedCount + updatedCount,
  }
}
