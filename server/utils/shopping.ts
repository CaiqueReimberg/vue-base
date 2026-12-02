import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm'
import { db } from '../database'
import {
  categories,
  shoppingFrequentItems,
  shoppingItems,
  transactions,
} from '../database/schema'
import { badRequest, notFound } from './auth'
import { roundMoney } from './billing'
import {
  assertFeatureFlagEnabled,
  getHouseholdVisibility,
  getPublicUsersMap,
} from './household'
import { getBrazilTodayParts } from './telegram'

export const SHOPPING_CATEGORIES = [
  'hortifruti',
  'carnes',
  'laticinios',
  'mercearia',
  'bebidas',
  'limpeza',
  'higiene',
  'casa',
  'outros',
] as const

export type ShoppingCategory = (typeof SHOPPING_CATEGORIES)[number]

const KEYWORD_CATEGORY_RULES: Array<{ category: ShoppingCategory; keywords: string[] }> = [
  {
    category: 'hortifruti',
    keywords: [
      'banana',
      'maçã',
      'maca',
      'tomate',
      'alface',
      'rucula',
      'rúcula',
      'cebola',
      'alho',
      'batata',
      'cenoura',
      'limão',
      'limao',
      'laranja',
      'uva',
      'mamão',
      'mamao',
      'abacate',
      'morango',
      'melancia',
      'melão',
      'abacaxi',
      'manga',
      'pera',
      'brócolis',
      'brocolis',
      'couve',
      'abobrinha',
      'pepino',
      'pimentão',
      'pimentao',
      'cheiro verde',
      'coentro',
      'salsinha',
      'hortifruti',
      'fruta',
      'verdura',
      'legume',
    ],
  },
  {
    category: 'carnes',
    keywords: [
      'frango',
      'carne',
      'patinho',
      'acém',
      'acem',
      'picanha',
      'alcatra',
      'maminha',
      'contra filé',
      'contrafile',
      'moída',
      'moida',
      'linguiça',
      'linguica',
      'bacon',
      'calabresa',
      'peixe',
      'tilápia',
      'tilapia',
      'salmão',
      'salmao',
      'presunto',
      'peito de peru',
      'mortadela',
      'salame',
      'queijo',
      'mussarela',
      'muçarela',
      'prato',
      'parmesão',
      'ovo',
      'ovos',
    ],
  },
  {
    category: 'laticinios',
    keywords: [
      'leite',
      'iogurte',
      'manteiga',
      'margarina',
      'requeijão',
      'requeijao',
      'creme de leite',
      'leite condensado',
      'chantilly',
      'yakult',
      'danone',
      'pão',
      'pao',
      'bisnaguinha',
      'torrada',
      'bolo',
      'tapioca',
      'rap10',
    ],
  },
  {
    category: 'bebidas',
    keywords: [
      'água mineral',
      'agua mineral',
      'água com gás',
      'suco',
      'refrigerante',
      'coca',
      'guaraná',
      'guarana',
      'pepsi',
      'cerveja',
      'vinho',
      'energético',
      'energetico',
      'chá ',
      'isotônico',
      'agua de coco',
      'água de coco',
    ],
  },
  {
    category: 'limpeza',
    keywords: [
      'detergente',
      'sabão',
      'sabao',
      'omo',
      'ypê',
      'ype',
      'amaciante',
      'downy',
      'água sanitária',
      'agua sanitaria',
      'candida',
      'desinfetante',
      'multiuso',
      'veja',
      'esponja',
      'bucha',
      'bombril',
      'saco de lixo',
      'papel toalha',
      'álcool',
      'alcool',
      'limpa ',
      'lustra',
    ],
  },
  {
    category: 'higiene',
    keywords: [
      'papel higiênico',
      'papel higienico',
      'shampoo',
      'xampu',
      'condicionador',
      'sabonete',
      'pasta de dente',
      'creme dental',
      'colgate',
      'fio dental',
      'enxaguante',
      'desodorante',
      'absorvente',
      'algodão',
      'cotonete',
      'lenço',
      'hidratante',
      'protetor solar',
      'dipirona',
      'paracetamol',
      'remédio',
      'farmácia',
    ],
  },
  {
    category: 'casa',
    keywords: [
      'ração',
      'racao',
      'sachê',
      'sache',
      'petisco',
      'areia de gato',
      'tapete higiênico',
      'pilha',
      'lâmpada',
      'lampada',
      'papel alumínio',
      'papel aluminio',
      'filme pvc',
      'papel manteiga',
      'guardanapo',
      'fósforo',
    ],
  },
  {
    category: 'mercearia',
    keywords: [
      'arroz',
      'feijão',
      'feijao',
      'macarrão',
      'macarrao',
      'massa',
      'lasanha',
      'azeite',
      'óleo',
      'oleo',
      'açúcar',
      'acucar',
      'adoçante',
      'sal',
      'café',
      'cafe',
      'filtro de café',
      'farinha',
      'aveia',
      'granola',
      'molho',
      'extrato',
      'ketchup',
      'maionese',
      'mostarda',
      'milho',
      'ervilha',
      'azeitona',
      'atum',
      'sardinha',
      'biscoito',
      'bolacha',
      'chocolate',
      'pipoca',
      'temper',
      'orégano',
      'fermento',
      'gelatina',
      'mel',
    ],
  },
]

const STARTER_SUGGESTIONS: Array<{
  name: string
  category: ShoppingCategory
  defaultQuantity: string | null
}> = [
  { name: 'Leite', category: 'laticinios', defaultQuantity: '6 un' },
  { name: 'Ovos', category: 'carnes', defaultQuantity: '1 dz' },
  { name: 'Pão de forma', category: 'laticinios', defaultQuantity: '1 pct' },
  { name: 'Banana', category: 'hortifruti', defaultQuantity: null },
  { name: 'Peito de frango', category: 'carnes', defaultQuantity: '1 kg' },
  { name: 'Arroz', category: 'mercearia', defaultQuantity: '1 pct' },
  { name: 'Feijão', category: 'mercearia', defaultQuantity: '1 kg' },
  { name: 'Café', category: 'mercearia', defaultQuantity: '1 pct' },
  { name: 'Detergente', category: 'limpeza', defaultQuantity: '2 un' },
  { name: 'Papel higiênico', category: 'higiene', defaultQuantity: '1 pct' },
]

export function detectShoppingCategory(rawName: string): ShoppingCategory {
  const lower = rawName.toLowerCase().trim()
  for (const rule of KEYWORD_CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.category
    }
  }
  return 'mercearia'
}

export function parseQuickShoppingInput(rawText: string): {
  name: string
  inferredQuantity: string | null
} {
  const trimmed = rawText.replace(/\s+/g, ' ').trim()
  // Ex.: "2x Leite" ou "3 Detergente"
  const prefixMatch = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(x|un|kg|g|l|ml|cx|pct|dz)\b\s+(.+)$/i)
  if (prefixMatch) {
    return {
      name: capitalizeFirst(prefixMatch[3].trim()),
      inferredQuantity: `${prefixMatch[1]} ${prefixMatch[2].toLowerCase()}`,
    }
  }

  // Ex.: "Leite 6 un" ou "Peito de frango 2kg"
  const suffixMatch = trimmed.match(/^(.+?)\s+(\d+(?:[.,]\d+)?\s*(?:x|un|kg|g|l|ml|cx|pct|dz))$/i)
  if (suffixMatch) {
    return {
      name: capitalizeFirst(suffixMatch[1].trim()),
      inferredQuantity: suffixMatch[2].replace(/\s+/g, ' ').toLowerCase(),
    }
  }

  return {
    name: capitalizeFirst(trimmed),
    inferredQuantity: null,
  }
}

function capitalizeFirst(str: string): string {
  if (!str) return str
  return str.charAt(0).toUpperCase() + str.slice(1)
}

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function assertShoppingEnabled(userId: string) {
  await assertFeatureFlagEnabled('shopping_list', 'O módulo de Lista de Compras', userId)
}

function buildShoppingVisibilityWhere(
  userId: string,
  visibility: { memberIds: string[]; partnerIds: string[] },
) {
  if (visibility.partnerIds.length > 0) {
    return and(
      inArray(shoppingItems.userId, visibility.memberIds),
      or(
        eq(shoppingItems.userId, userId),
        and(inArray(shoppingItems.userId, visibility.partnerIds), eq(shoppingItems.isShared, true)),
      )!,
    )!
  }
  return eq(shoppingItems.userId, userId)
}

export async function getShoppingListResponse(userId: string) {
  await assertShoppingEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [rows, freqRows, usersMap] = await Promise.all([
    db
      .select()
      .from(shoppingItems)
      .where(buildShoppingVisibilityWhere(userId, visibility))
      .orderBy(asc(shoppingItems.checked), desc(shoppingItems.createdAt)),
    db
      .select()
      .from(shoppingFrequentItems)
      .where(inArray(shoppingFrequentItems.userId, visibility.memberIds))
      .orderBy(desc(shoppingFrequentItems.timesAdded), desc(shoppingFrequentItems.lastAddedAt))
      .limit(24),
    getPublicUsersMap(visibility.memberIds),
  ])

  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category as ShoppingCategory,
    quantity: r.quantity ?? null,
    estimatedPrice: r.estimatedPrice != null ? Number(r.estimatedPrice) : null,
    checked: Boolean(r.checked),
    checkedAt: r.checkedAt ?? null,
    isShared: Boolean(r.isShared),
    notes: r.notes ?? null,
    owner: usersMap.get(r.userId) ?? null,
    isMine: r.userId === userId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }))

  // Monta sugestões inteligentes (frequentes da casa + essenciais iniciais) sem repetir o que já está pendente na lista
  const activePendingKeys = new Set(
    items.filter((i) => !i.checked).map((i) => normalizeKey(i.name)),
  )
  const seenFreqKeys = new Set<string>()
  const frequentSuggestions: Array<{
    name: string
    category: ShoppingCategory
    defaultQuantity: string | null
    timesAdded: number
  }> = []

  for (const f of freqRows) {
    const k = normalizeKey(f.name)
    if (!k || activePendingKeys.has(k) || seenFreqKeys.has(k)) continue
    seenFreqKeys.add(k)
    frequentSuggestions.push({
      name: f.name,
      category: (SHOPPING_CATEGORIES.includes(f.category as ShoppingCategory)
        ? f.category
        : 'mercearia') as ShoppingCategory,
      defaultQuantity: f.defaultQuantity ?? null,
      timesAdded: Number(f.timesAdded || 1),
    })
    if (frequentSuggestions.length >= 12) break
  }

  if (frequentSuggestions.length < 10) {
    for (const starter of STARTER_SUGGESTIONS) {
      const k = normalizeKey(starter.name)
      if (activePendingKeys.has(k) || seenFreqKeys.has(k)) continue
      seenFreqKeys.add(k)
      frequentSuggestions.push({
        name: starter.name,
        category: starter.category,
        defaultQuantity: starter.defaultQuantity,
        timesAdded: 0,
      })
      if (frequentSuggestions.length >= 10) break
    }
  }

  return {
    items,
    frequentSuggestions,
  }
}

export async function createShoppingItem(
  userId: string,
  payload: {
    name?: string
    category?: string
    quantity?: string | null
    estimatedPrice?: number | null
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertShoppingEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const rawInput = (payload.name || '').trim()
  if (!rawInput || rawInput.length > 120) {
    badRequest('Informe o nome do item (até 120 caracteres).')
  }

  const parsed = parseQuickShoppingInput(rawInput)
  const finalName = parsed.name
  const explicitQty = payload.quantity != null ? payload.quantity.trim() : ''
  const finalQty = (explicitQty || parsed.inferredQuantity || '').slice(0, 32) || null

  const rawCat = (payload.category || '').trim() as ShoppingCategory
  const finalCategory: ShoppingCategory = SHOPPING_CATEGORIES.includes(rawCat)
    ? rawCat
    : detectShoppingCategory(finalName)

  const estimatedPrice =
    payload.estimatedPrice != null && Number.isFinite(Number(payload.estimatedPrice)) && Number(payload.estimatedPrice) > 0
      ? roundMoney(Number(payload.estimatedPrice))
      : null

  const isShared =
    typeof payload.isShared === 'boolean'
      ? payload.isShared
      : visibility.partnerIds.length > 0

  const notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  const now = new Date().toISOString()

  // Idempotência amigável: se já existir o mesmo item NÃO marcado na mesma visibilidade, apenas atualiza quantidade/categoria
  const existingRows = await db
    .select()
    .from(shoppingItems)
    .where(and(buildShoppingVisibilityWhere(userId, visibility), eq(shoppingItems.checked, false)))

  const targetNorm = normalizeKey(finalName)
  const duplicate = existingRows.find(
    (r) => normalizeKey(r.name) === targetNorm && Boolean(r.isShared) === isShared,
  )

  if (duplicate) {
    await db
      .update(shoppingItems)
      .set({
        quantity: finalQty ?? duplicate.quantity,
        category: payload.category ? finalCategory : duplicate.category,
        estimatedPrice: estimatedPrice ?? duplicate.estimatedPrice,
        notes: notes ?? duplicate.notes,
        updatedAt: now,
      })
      .where(eq(shoppingItems.id, duplicate.id))
  } else {
    await db.insert(shoppingItems).values({
      id: randomUUID(),
      name: finalName,
      category: finalCategory,
      quantity: finalQty,
      estimatedPrice,
      checked: false,
      checkedAt: null,
      isShared,
      notes,
      userId,
      familyId: visibility.familyId,
      createdAt: now,
      updatedAt: now,
    })
  }

  // Atualiza memória de itens frequentes deste usuário
  const [existingFreq] = await db
    .select()
    .from(shoppingFrequentItems)
    .where(
      and(
        eq(shoppingFrequentItems.userId, userId),
        eq(shoppingFrequentItems.normalizedName, targetNorm),
      ),
    )
    .limit(1)

  if (existingFreq) {
    await db
      .update(shoppingFrequentItems)
      .set({
        name: finalName,
        category: finalCategory,
        defaultQuantity: finalQty ?? existingFreq.defaultQuantity,
        timesAdded: Number(existingFreq.timesAdded || 1) + 1,
        lastAddedAt: now,
      })
      .where(eq(shoppingFrequentItems.id, existingFreq.id))
  } else {
    await db.insert(shoppingFrequentItems).values({
      id: randomUUID(),
      normalizedName: targetNorm,
      name: finalName,
      category: finalCategory,
      defaultQuantity: finalQty,
      timesAdded: 1,
      lastAddedAt: now,
      userId,
      familyId: visibility.familyId,
    })
  }

  return getShoppingListResponse(userId)
}

export async function updateShoppingItem(
  userId: string,
  itemId: string,
  payload: {
    name?: string
    category?: string
    quantity?: string | null
    estimatedPrice?: number | null
    checked?: boolean
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertShoppingEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(shoppingItems)
    .where(and(eq(shoppingItems.id, itemId), buildShoppingVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Item da lista não encontrado.')
  }

  const now = new Date().toISOString()
  const updates: Partial<typeof shoppingItems.$inferInsert> = {
    updatedAt: now,
  }

  if (payload.name !== undefined) {
    const clean = payload.name.trim()
    if (!clean || clean.length > 120) badRequest('Nome inválido.')
    updates.name = clean
  }

  if (payload.category !== undefined) {
    const cat = payload.category.trim() as ShoppingCategory
    if (!SHOPPING_CATEGORIES.includes(cat)) badRequest('Categoria inválida.')
    updates.category = cat
  }

  if (payload.quantity !== undefined) {
    updates.quantity = payload.quantity ? payload.quantity.trim().slice(0, 32) : null
  }

  if (payload.estimatedPrice !== undefined) {
    const num = Number(payload.estimatedPrice)
    updates.estimatedPrice = Number.isFinite(num) && num > 0 ? roundMoney(num) : null
  }

  if (typeof payload.checked === 'boolean') {
    updates.checked = payload.checked
    updates.checkedAt = payload.checked ? now : null
  }

  if (typeof payload.isShared === 'boolean') {
    updates.isShared = payload.isShared
  }

  if (payload.notes !== undefined) {
    updates.notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  }

  await db.update(shoppingItems).set(updates).where(eq(shoppingItems.id, itemId))
  return getShoppingListResponse(userId)
}

export async function deleteShoppingItem(userId: string, itemId: string) {
  await assertShoppingEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(shoppingItems)
    .where(and(eq(shoppingItems.id, itemId), buildShoppingVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Item da lista não encontrado.')
  }

  await db.delete(shoppingItems).where(eq(shoppingItems.id, itemId))
  return getShoppingListResponse(userId)
}

export async function checkoutShoppingItems(
  userId: string,
  payload: {
    scope?: 'shared' | 'individual'
    recordExpense?: boolean
    totalAmount?: number
    description?: string
  },
) {
  await assertShoppingEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const visibleChecked = await db
    .select()
    .from(shoppingItems)
    .where(and(buildShoppingVisibilityWhere(userId, visibility), eq(shoppingItems.checked, true)))

  const targetChecked =
    payload.scope === 'individual'
      ? visibleChecked.filter((i) => i.userId === userId && !i.isShared)
      : payload.scope === 'shared'
        ? visibleChecked.filter((i) => Boolean(i.isShared))
        : visibleChecked

  if (targetChecked.length > 0) {
    await db
      .delete(shoppingItems)
      .where(
        inArray(
          shoppingItems.id,
          targetChecked.map((i) => i.id),
        ),
      )
  }

  let createdExpenseId: string | null = null
  if (payload.recordExpense) {
    const amount = Number(payload.totalAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      badRequest('Informe o valor total da compra para registrar no financeiro.')
    }

    const [supermarketCat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.name, 'Supermercado'))
      .limit(1)

    const now = new Date().toISOString()
    const { referenceMonth } = getBrazilTodayParts()
    const txId = randomUUID()
    const cleanDesc =
      (payload.description || '').trim() ||
      `Supermercado (${targetChecked.length || 1} itens da lista)`

    await db.insert(transactions).values({
      id: txId,
      type: 'expense',
      amount: roundMoney(amount),
      description: cleanDesc,
      occurredAt: now,
      dueDate: now.slice(0, 10),
      paidAt: now,
      referenceMonth,
      status: 'cleared',
      kind: null,
      isShared: payload.scope === 'shared' && visibility.partnerIds.length > 0,
      userId,
      paidByUserId: userId,
      categoryId: supermarketCat?.id ?? null,
      familyId: visibility.familyId,
      createdAt: now,
      updatedAt: now,
    })
    createdExpenseId = txId
  }

  const listState = await getShoppingListResponse(userId)
  return {
    ...listState,
    clearedCount: targetChecked.length,
    createdExpenseId,
  }
}
