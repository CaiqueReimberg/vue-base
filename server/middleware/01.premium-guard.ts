import { requireAuthUser } from '../utils/auth'
import { assertPremiumUser } from '../utils/household'

export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/')) return

  const pathname = event.path.split('?')[0].replace(/\/+$/, '')

  // Rotas públicas, webhook externo, cronjobs, próprio perfil, mural de sugestões e administração
  if (
    pathname === '/api/health' ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/telegram/webhook' ||
    pathname.startsWith('/api/cron/') ||
    pathname === '/api/users/me' ||
    pathname === '/api/suggestions' ||
    pathname.startsWith('/api/suggestions/') ||
    pathname.startsWith('/api/admin/')
  ) {
    return
  }

  const { userId } = requireAuthUser(event)
  await assertPremiumUser(userId)
})
