import { db } from '../../../database'
import { featureFlags } from '../../../database/schema'
import { requireAuthUser } from '../../../utils/auth'
import { assertAdminUser, DEFAULT_FEATURE_FLAGS } from '../../../utils/household'

export default defineEventHandler(async (event) => {
  const { userId } = requireAuthUser(event)
  await assertAdminUser(userId)

  const rows = await db.select().from(featureFlags)
  const dbMap = new Map(rows.map((r) => [r.key, r]))

  return DEFAULT_FEATURE_FLAGS.map((def) => {
    const row = dbMap.get(def.key)
    const enabled = row ? Boolean(row.enabled) : Boolean(def.enabled)
    const adminOnly = row ? Boolean(row.adminOnly) : Boolean(def.adminOnly)
    const mode: 'all' | 'admin_only' | 'disabled' = !enabled
      ? 'disabled'
      : adminOnly
        ? 'admin_only'
        : 'all'

    return {
      key: def.key,
      label: row?.label || def.label,
      description: row?.description || def.description,
      enabled,
      adminOnly,
      mode,
      updatedAt: row?.updatedAt || new Date().toISOString(),
    }
  })
})
