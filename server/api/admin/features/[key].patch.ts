import { eq } from 'drizzle-orm'
import { getRouterParam, readBody } from 'h3'
import { db } from '../../../database'
import { featureFlags } from '../../../database/schema'
import { badRequest, notFound, requireAuthUser } from '../../../utils/auth'
import { assertAdminUser, DEFAULT_FEATURE_FLAGS } from '../../../utils/household'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  await assertAdminUser(userId)

  const key = getRouterParam(event, 'key')
  if (!key) {
    badRequest('Chave da funcionalidade obrigatória')
  }

  const def = DEFAULT_FEATURE_FLAGS.find((f) => f.key === key)
  if (!def) {
    notFound('Funcionalidade não encontrada')
  }

  const body = await readBody<{
    mode?: 'all' | 'admin_only' | 'disabled'
    enabled?: boolean
    adminOnly?: boolean
  }>(event)

  let nextEnabled = Boolean(def.enabled)
  let nextAdminOnly = Boolean(def.adminOnly)

  if (body?.mode) {
    if (body.mode === 'all') {
      nextEnabled = true
      nextAdminOnly = false
    } else if (body.mode === 'admin_only') {
      nextEnabled = true
      nextAdminOnly = true
    } else if (body.mode === 'disabled') {
      nextEnabled = false
      nextAdminOnly = false
    } else {
      badRequest('Modo inválido. Use all, admin_only ou disabled.')
    }
  } else if (typeof body?.enabled === 'boolean') {
    nextEnabled = body.enabled
    nextAdminOnly = typeof body?.adminOnly === 'boolean' ? body.adminOnly : false
  } else {
    badRequest('Informe mode (all | admin_only | disabled) ou enabled')
  }

  const now = new Date().toISOString()
  const [existing] = await db
    .select()
    .from(featureFlags)
    .where(eq(featureFlags.key, key))
    .limit(1)

  if (existing) {
    await db
      .update(featureFlags)
      .set({
        enabled: nextEnabled,
        adminOnly: nextAdminOnly,
        updatedAt: now,
      })
      .where(eq(featureFlags.key, key))
  } else {
    await db.insert(featureFlags).values({
      key: def.key,
      label: def.label,
      description: def.description,
      enabled: nextEnabled,
      adminOnly: nextAdminOnly,
      updatedAt: now,
    })
  }

  const mode: 'all' | 'admin_only' | 'disabled' = !nextEnabled
    ? 'disabled'
    : nextAdminOnly
      ? 'admin_only'
      : 'all'

  return {
    key: def.key,
    label: existing?.label || def.label,
    description: existing?.description || def.description,
    enabled: nextEnabled,
    adminOnly: nextAdminOnly,
    mode,
    updatedAt: now,
  }
})
