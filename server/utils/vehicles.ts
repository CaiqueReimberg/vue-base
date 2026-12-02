import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm'
import { db } from '../database'
import { categories, transactions, vehicleRecords, vehicles } from '../database/schema'
import { badRequest, notFound } from './auth'
import { roundMoney } from './billing'
import {
  assertFeatureFlagEnabled,
  getHouseholdVisibility,
  getPublicUsersMap,
} from './household'
import { getBrazilTodayParts } from './telegram'

export const VEHICLE_FUEL_TYPES = [
  'flex',
  'gasolina',
  'etanol',
  'diesel',
  'hibrido',
  'eletrico',
] as const

export type VehicleFuelType = (typeof VEHICLE_FUEL_TYPES)[number]

export const VEHICLE_RECORD_TYPES = [
  'manutencao',
  'documento',
  'abastecimento',
  'estetica',
] as const

export type VehicleRecordType = (typeof VEHICLE_RECORD_TYPES)[number]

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

function diffDaysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number)
  const [ty, tm, td] = toIso.split('-').map(Number)
  const fromUtc = Date.UTC(fy, fm - 1, fd)
  const toUtc = Date.UTC(ty, tm - 1, td)
  return Math.round((toUtc - fromUtc) / 86400000)
}

export async function assertVehiclesEnabled(userId: string) {
  await assertFeatureFlagEnabled('vehicles', 'Histórico do Carro', userId)
}

function buildVehicleVisibilityWhere(
  userId: string,
  visibility: { memberIds: string[]; familyId: string | null },
) {
  if (visibility.memberIds.length <= 1) {
    return eq(vehicles.userId, userId)
  }
  return or(
    eq(vehicles.userId, userId),
    and(
      inArray(vehicles.userId, visibility.memberIds),
      eq(vehicles.isShared, true),
    ),
  )!
}

export async function getVehiclesResponse(userId: string) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr } = getBrazilTodayParts()
  const currentYear = Number(todayStr.slice(0, 4))

  const vehicleRows = await db
    .select()
    .from(vehicles)
    .where(buildVehicleVisibilityWhere(userId, visibility))
    .orderBy(asc(vehicles.createdAt))

  const vehicleIds = vehicleRows.map((v) => v.id)
  const recordRows =
    vehicleIds.length > 0
      ? await db
          .select()
          .from(vehicleRecords)
          .where(inArray(vehicleRecords.vehicleId, vehicleIds))
          .orderBy(desc(vehicleRecords.serviceDate), desc(vehicleRecords.createdAt))
      : []

  const allUserIds = new Set<string>(visibility.memberIds)
  for (const v of vehicleRows) allUserIds.add(v.userId)
  for (const r of recordRows) allUserIds.add(r.userId)
  const usersMap = await getPublicUsersMap(Array.from(allUserIds))

  const recordsByVehicle = new Map<string, Array<typeof vehicleRecords.$inferSelect>>()
  for (const r of recordRows) {
    const arr = recordsByVehicle.get(r.vehicleId) ?? []
    arr.push(r)
    recordsByVehicle.set(r.vehicleId, arr)
  }

  const mappedVehicles = vehicleRows.map((v) => {
    const vRecords = recordsByVehicle.get(v.id) ?? []
    const currentKm = Math.max(0, Number(v.currentKm || 0))
    const owner = usersMap.get(v.userId) ?? null

    // Agrupa pelo título normalizado para considerar apenas o registro mais recente de cada revisão
    const latestWithReminderByTitle = new Map<string, typeof vehicleRecords.$inferSelect>()
    for (const r of vRecords) {
      if (!r.nextDueDate && (r.nextDueKm == null || r.nextDueKm <= 0)) continue
      const key = normalizeKey(r.title)
      if (!latestWithReminderByTitle.has(key)) {
        latestWithReminderByTitle.set(key, r)
      }
    }

    const alerts: Array<{
      recordId: string
      title: string
      type: VehicleRecordType
      severity: 'overdue' | 'soon' | 'scheduled'
      kmRemaining: number | null
      daysRemaining: number | null
      nextDueKm: number | null
      nextDueDate: string | null
    }> = []

    for (const r of latestWithReminderByTitle.values()) {
      const nextKm = r.nextDueKm != null && r.nextDueKm > 0 ? Number(r.nextDueKm) : null
      const nextDate = r.nextDueDate && isValidIsoDate(r.nextDueDate) ? r.nextDueDate : null
      const kmRemaining = nextKm != null ? nextKm - currentKm : null
      const daysRemaining = nextDate != null ? diffDaysBetween(todayStr, nextDate) : null

      const isKmOverdue = kmRemaining != null && kmRemaining <= 0
      const isDateOverdue = daysRemaining != null && daysRemaining < 0
      const isKmSoon = kmRemaining != null && kmRemaining > 0 && kmRemaining <= 1500
      const isDateSoon = daysRemaining != null && daysRemaining >= 0 && daysRemaining <= 30

      let severity: 'overdue' | 'soon' | 'scheduled' = 'scheduled'
      if (isKmOverdue || isDateOverdue) {
        severity = 'overdue'
      } else if (isKmSoon || isDateSoon) {
        severity = 'soon'
      }

      alerts.push({
        recordId: r.id,
        title: r.title,
        type: (VEHICLE_RECORD_TYPES.includes(r.type as VehicleRecordType)
          ? r.type
          : 'manutencao') as VehicleRecordType,
        severity,
        kmRemaining,
        daysRemaining,
        nextDueKm: nextKm,
        nextDueDate: nextDate,
      })
    }

    alerts.sort((a, b) => {
      const rank = { overdue: 0, soon: 1, scheduled: 2 }
      return rank[a.severity] - rank[b.severity]
    })

    let totalSpentAllTime = 0
    let totalSpentYear = 0
    const mappedRecords = vRecords.map((r) => {
      const costVal = r.cost != null && Number.isFinite(Number(r.cost)) ? roundMoney(Number(r.cost)) : null
      if (costVal != null && costVal > 0) {
        totalSpentAllTime = roundMoney(totalSpentAllTime + costVal)
        if (Number(r.serviceDate.slice(0, 4)) === currentYear) {
          totalSpentYear = roundMoney(totalSpentYear + costVal)
        }
      }
      const author = usersMap.get(r.userId) ?? null
      return {
        id: r.id,
        vehicleId: r.vehicleId,
        type: (VEHICLE_RECORD_TYPES.includes(r.type as VehicleRecordType)
          ? r.type
          : 'manutencao') as VehicleRecordType,
        title: r.title,
        serviceDate: r.serviceDate,
        kmAtService: r.kmAtService != null ? Number(r.kmAtService) : null,
        cost: costVal,
        nextDueDate: r.nextDueDate ?? null,
        nextDueKm: r.nextDueKm != null ? Number(r.nextDueKm) : null,
        shopName: r.shopName ?? null,
        notes: r.notes ?? null,
        hasLinkedExpense: Boolean(r.expenseTransactionId),
        authorName: author ? author.name || author.email.split('@')[0] : null,
      }
    })

    return {
      id: v.id,
      name: v.name,
      brandModel: v.brandModel ?? null,
      plate: v.plate ?? null,
      year: v.year != null ? Number(v.year) : null,
      fuelType: (VEHICLE_FUEL_TYPES.includes(v.fuelType as VehicleFuelType)
        ? v.fuelType
        : 'flex') as VehicleFuelType,
      currentKm,
      isShared: Boolean(v.isShared),
      notes: v.notes ?? null,
      isOwn: v.userId === userId,
      ownerName: owner ? owner.name || owner.email.split('@')[0] : null,
      totalSpentYear,
      totalSpentAllTime,
      alerts,
      records: mappedRecords,
    }
  })

  return {
    todayDate: todayStr,
    hasPartner: visibility.partnerIds.length > 0,
    vehicles: mappedVehicles,
  }
}

export async function createVehicle(
  userId: string,
  payload: {
    name?: string
    brandModel?: string | null
    plate?: string | null
    year?: number | null
    fuelType?: string
    currentKm?: number | null
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const name = (payload.name || '').trim()
  if (!name || name.length > 100) {
    badRequest('Informe o apelido ou modelo do veículo (até 100 caracteres).')
  }

  const brandModel = payload.brandModel ? payload.brandModel.trim().slice(0, 120) : null
  const plate = payload.plate ? payload.plate.trim().toUpperCase().slice(0, 12) : null
  const yearNum = payload.year != null ? Math.round(Number(payload.year)) : null
  const year = yearNum && yearNum >= 1950 && yearNum <= 2100 ? yearNum : null
  const fuelType: VehicleFuelType = VEHICLE_FUEL_TYPES.includes(payload.fuelType as VehicleFuelType)
    ? (payload.fuelType as VehicleFuelType)
    : 'flex'
  const kmNum = payload.currentKm != null ? Math.round(Number(payload.currentKm)) : 0
  const currentKm = Number.isFinite(kmNum) && kmNum >= 0 ? kmNum : 0
  const isShared =
    typeof payload.isShared === 'boolean'
      ? payload.isShared
      : visibility.partnerIds.length > 0
  const notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  const now = new Date().toISOString()

  await db.insert(vehicles).values({
    id: randomUUID(),
    name,
    brandModel,
    plate,
    year,
    fuelType,
    currentKm,
    isShared,
    notes,
    userId,
    familyId: visibility.familyId,
    createdAt: now,
    updatedAt: now,
  })

  return getVehiclesResponse(userId)
}

export async function updateVehicle(
  userId: string,
  vehicleId: string,
  payload: {
    name?: string
    brandModel?: string | null
    plate?: string | null
    year?: number | null
    fuelType?: string
    currentKm?: number | null
    isShared?: boolean
    notes?: string | null
  },
) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), buildVehicleVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Veículo não encontrado.')
  }

  const now = new Date().toISOString()
  const updates: Partial<typeof vehicles.$inferInsert> = {
    updatedAt: now,
  }

  if (payload.name !== undefined) {
    const clean = payload.name.trim()
    if (!clean || clean.length > 100) badRequest('Nome inválido.')
    updates.name = clean
  }
  if (payload.brandModel !== undefined) {
    updates.brandModel = payload.brandModel ? payload.brandModel.trim().slice(0, 120) : null
  }
  if (payload.plate !== undefined) {
    updates.plate = payload.plate ? payload.plate.trim().toUpperCase().slice(0, 12) : null
  }
  if (payload.year !== undefined) {
    const y = payload.year != null ? Math.round(Number(payload.year)) : null
    updates.year = y && y >= 1950 && y <= 2100 ? y : null
  }
  if (payload.fuelType !== undefined && VEHICLE_FUEL_TYPES.includes(payload.fuelType as VehicleFuelType)) {
    updates.fuelType = payload.fuelType
  }
  if (payload.currentKm !== undefined && payload.currentKm != null) {
    const km = Math.round(Number(payload.currentKm))
    if (Number.isFinite(km) && km >= 0) {
      updates.currentKm = km
    }
  }
  if (typeof payload.isShared === 'boolean') {
    updates.isShared = payload.isShared
  }
  if (payload.notes !== undefined) {
    updates.notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  }

  await db.update(vehicles).set(updates).where(eq(vehicles.id, vehicleId))
  return getVehiclesResponse(userId)
}

export async function deleteVehicle(userId: string, vehicleId: string) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [existing] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), buildVehicleVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!existing) {
    notFound('Veículo não encontrado.')
  }

  await db.delete(vehicles).where(eq(vehicles.id, vehicleId))
  return getVehiclesResponse(userId)
}

export async function createVehicleRecord(
  userId: string,
  vehicleId: string,
  payload: {
    type?: string
    title?: string
    serviceDate?: string
    kmAtService?: number | null
    cost?: number | null
    nextDueDate?: string | null
    nextDueKm?: number | null
    shopName?: string | null
    notes?: string | null
    recordExpense?: boolean
  },
) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)
  const { dateStr: todayStr } = getBrazilTodayParts()

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), buildVehicleVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!vehicle) {
    notFound('Veículo não encontrado.')
  }

  const title = (payload.title || '').trim()
  if (!title || title.length > 140) {
    badRequest('Informe a descrição do serviço ou registro (até 140 caracteres).')
  }

  const type: VehicleRecordType = VEHICLE_RECORD_TYPES.includes(payload.type as VehicleRecordType)
    ? (payload.type as VehicleRecordType)
    : 'manutencao'

  const serviceDate = isValidIsoDate(payload.serviceDate) ? payload.serviceDate : todayStr
  const kmAtService =
    payload.kmAtService != null && Number.isFinite(Number(payload.kmAtService)) && Number(payload.kmAtService) >= 0
      ? Math.round(Number(payload.kmAtService))
      : null

  const cost =
    payload.cost != null && Number.isFinite(Number(payload.cost)) && Number(payload.cost) > 0
      ? roundMoney(Number(payload.cost))
      : null

  const nextDueDate = isValidIsoDate(payload.nextDueDate) ? payload.nextDueDate : null
  const nextDueKm =
    payload.nextDueKm != null && Number.isFinite(Number(payload.nextDueKm)) && Number(payload.nextDueKm) > 0
      ? Math.round(Number(payload.nextDueKm))
      : null

  const shopName = payload.shopName ? payload.shopName.trim().slice(0, 100) : null
  const notes = payload.notes ? payload.notes.trim().slice(0, 240) : null
  const now = new Date().toISOString()

  let expenseTransactionId: string | null = null
  if (payload.recordExpense && cost != null && cost > 0) {
    let targetCategoryName = 'Manutenção Veículo'
    if (type === 'abastecimento') {
      targetCategoryName = 'Combustível'
    } else if (type === 'documento') {
      targetCategoryName = normalizeKey(title).includes('ipva') || normalizeKey(title).includes('licenciamento')
        ? 'Impostos'
        : 'Seguro Veículo'
    }

    const [catRow] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.name, targetCategoryName))
      .limit(1)

    const txId = randomUUID()
    await db.insert(transactions).values({
      id: txId,
      type: 'expense',
      amount: cost,
      description: `${vehicle.name}: ${title}`,
      occurredAt: now,
      dueDate: serviceDate,
      paidAt: now,
      referenceMonth: serviceDate.slice(0, 7),
      status: 'cleared',
      kind: null,
      isShared: Boolean(vehicle.isShared) && visibility.partnerIds.length > 0,
      userId,
      paidByUserId: userId,
      categoryId: catRow?.id ?? null,
      familyId: visibility.familyId,
      createdAt: now,
      updatedAt: now,
    })
    expenseTransactionId = txId
  }

  await db.insert(vehicleRecords).values({
    id: randomUUID(),
    vehicleId: vehicle.id,
    type,
    title,
    serviceDate,
    kmAtService,
    cost,
    nextDueDate,
    nextDueKm,
    shopName,
    notes,
    expenseTransactionId,
    userId,
    createdAt: now,
    updatedAt: now,
  })

  if (kmAtService != null && kmAtService > Number(vehicle.currentKm || 0)) {
    await db
      .update(vehicles)
      .set({ currentKm: kmAtService, updatedAt: now })
      .where(eq(vehicles.id, vehicle.id))
  }

  return getVehiclesResponse(userId)
}

export async function deleteVehicleRecord(userId: string, vehicleId: string, recordId: string) {
  await assertVehiclesEnabled(userId)
  const visibility = await getHouseholdVisibility(userId)

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), buildVehicleVisibilityWhere(userId, visibility)))
    .limit(1)

  if (!vehicle) {
    notFound('Veículo não encontrado.')
  }

  const [record] = await db
    .select()
    .from(vehicleRecords)
    .where(and(eq(vehicleRecords.id, recordId), eq(vehicleRecords.vehicleId, vehicle.id)))
    .limit(1)

  if (!record) {
    notFound('Registro do veículo não encontrado.')
  }

  await db.delete(vehicleRecords).where(eq(vehicleRecords.id, recordId))
  return getVehiclesResponse(userId)
}
