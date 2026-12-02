import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm'
import { db } from '../database'
import { suggestionVotes, suggestions, users } from '../database/schema'
import { badRequest, notFound } from './auth'
import { assertFeatureFlagEnabled, getUserOrThrow } from './household'
import { escapeTelegramHtml, getTelegramBotToken, sendTelegramHtmlMessage } from './telegram'

export const VALID_SUGGESTION_CATEGORIES = ['feature', 'improvement', 'ui', 'bug'] as const
export type SuggestionCategory = (typeof VALID_SUGGESTION_CATEGORIES)[number]

export const VALID_SUGGESTION_STATUSES = [
  'open',
  'under_review',
  'planned',
  'done',
  'declined',
] as const
export type SuggestionStatus = (typeof VALID_SUGGESTION_STATUSES)[number]

function formatAuthorDisplayName(u: { name: string | null; email: string } | undefined): string {
  if (!u) return 'Usuário'
  if (u.name && u.name.trim()) {
    return u.name.trim().split(/\s+/)[0]
  }
  return u.email.split('@')[0] || 'Usuário'
}

export async function listSuggestionsForViewer(viewerUserId: string) {
  await assertFeatureFlagEnabled('suggestions', 'O mural de Sugestões', viewerUserId)
  const viewer = await getUserOrThrow(viewerUserId)
  const viewerIsAdmin = Boolean(viewer.isAdmin)

  const rows = await db.select().from(suggestions).orderBy(desc(suggestions.createdAt))
  if (rows.length === 0) return []

  const suggestionIds = rows.map((r) => r.id)
  const authorIds = Array.from(new Set(rows.map((r) => r.userId)))

  const [voteRows, authorRows] = await Promise.all([
    db
      .select()
      .from(suggestionVotes)
      .where(inArray(suggestionVotes.suggestionId, suggestionIds)),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(inArray(users.id, authorIds)),
  ])

  const authorMap = new Map(authorRows.map((a) => [a.id, a]))
  const votesCountById = new Map<string, number>()
  const votedByMeSet = new Set<string>()

  for (const v of voteRows) {
    votesCountById.set(v.suggestionId, (votesCountById.get(v.suggestionId) ?? 0) + 1)
    if (v.userId === viewerUserId) {
      votedByMeSet.add(v.suggestionId)
    }
  }

  const mapped = rows
    .filter((r) => {
      // Ideias arquivadas ficam visíveis para o próprio autor e para administradores
      if (r.status === 'declined') {
        return viewerIsAdmin || r.userId === viewerUserId
      }
      return true
    })
    .map((r) => {
      const author = authorMap.get(r.userId)
      return {
        id: r.id,
        title: r.title,
        description: r.description,
        category: r.category as SuggestionCategory,
        status: r.status as SuggestionStatus,
        adminNote: r.adminNote ?? null,
        votesCount: votesCountById.get(r.id) ?? 0,
        votedByMe: votedByMeSet.has(r.id),
        isMine: r.userId === viewerUserId,
        authorName: formatAuthorDisplayName(author),
        ...(viewerIsAdmin ? { authorEmail: author?.email ?? null } : {}),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }
    })

  // Ordena por mais votadas primeiro, mantendo concluídas/arquivadas abaixo das abertas/planejadas quando empatadas
  const statusWeight: Record<string, number> = {
    planned: 0,
    under_review: 1,
    open: 2,
    done: 3,
    declined: 4,
  }

  mapped.sort((a, b) => {
    const aArchive = a.status === 'done' || a.status === 'declined' ? 1 : 0
    const bArchive = b.status === 'done' || b.status === 'declined' ? 1 : 0
    if (aArchive !== bArchive) return aArchive - bArchive
    if (b.votesCount !== a.votesCount) return b.votesCount - a.votesCount
    const sw = (statusWeight[a.status] ?? 2) - (statusWeight[b.status] ?? 2)
    if (sw !== 0) return sw
    return b.createdAt.localeCompare(a.createdAt)
  })

  return mapped
}

async function notifyAdminsOnTelegram(params: {
  authorName: string
  authorEmail: string
  title: string
  description: string
  category: SuggestionCategory
}) {
  if (!getTelegramBotToken()) return

  const admins = await db
    .select({ telegramChatId: users.telegramChatId })
    .from(users)
    .where(and(eq(users.isAdmin, true), isNotNull(users.telegramChatId)))

  if (admins.length === 0) return

  const categoryLabels: Record<SuggestionCategory, string> = {
    feature: 'Nova funcionalidade',
    improvement: 'Melhoria',
    ui: 'Visual / Usabilidade',
    bug: 'Problema / Ajuste',
  }

  const html = [
    `💡 <b>Nova sugestão enviada no DuoPact!</b>`,
    ``,
    `<b>Autor:</b> ${escapeTelegramHtml(params.authorName)} (${escapeTelegramHtml(params.authorEmail)})`,
    `<b>Tipo:</b> ${categoryLabels[params.category] || 'Sugestão'}`,
    `<b>Título:</b> ${escapeTelegramHtml(params.title)}`,
    ``,
    `<i>${escapeTelegramHtml(params.description.slice(0, 500))}</i>`,
  ].join('\n')

  await Promise.allSettled(
    admins
      .filter((a) => Boolean(a.telegramChatId))
      .map((a) => sendTelegramHtmlMessage(String(a.telegramChatId), html)),
  )
}

export async function createSuggestion(
  userId: string,
  payload: {
    title?: string
    description?: string
    category?: string
  },
) {
  await assertFeatureFlagEnabled('suggestions', 'O mural de Sugestões', userId)
  const user = await getUserOrThrow(userId)

  const title = (payload.title || '').trim()
  const description = (payload.description || '').trim()
  const rawCat = (payload.category || 'feature').trim() as SuggestionCategory

  if (title.length < 3 || title.length > 120) {
    badRequest('Informe um título entre 3 e 120 caracteres.')
  }
  if (description.length < 5 || description.length > 1500) {
    badRequest('Descreva sua sugestão com pelo menos 5 caracteres (máximo 1500).')
  }

  const category: SuggestionCategory = VALID_SUGGESTION_CATEGORIES.includes(rawCat)
    ? rawCat
    : 'feature'

  const now = new Date().toISOString()
  const id = randomUUID()

  await db.insert(suggestions).values({
    id,
    title,
    description,
    category,
    status: 'open',
    adminNote: null,
    userId,
    createdAt: now,
    updatedAt: now,
  })

  // Já registra o apoio inicial de quem sugeriu
  await db.insert(suggestionVotes).values({
    id: randomUUID(),
    suggestionId: id,
    userId,
    createdAt: now,
  })

  // Dispara aviso silencioso no Telegram dos admins conectados (sem bloquear resposta)
  notifyAdminsOnTelegram({
    authorName: formatAuthorDisplayName(user),
    authorEmail: user.email,
    title,
    description,
    category,
  }).catch(() => undefined)

  const list = await listSuggestionsForViewer(userId)
  return list.find((item) => item.id === id) ?? null
}

export async function toggleSuggestionVote(userId: string, suggestionId: string) {
  await assertFeatureFlagEnabled('suggestions', 'O mural de Sugestões', userId)

  const [existingSuggestion] = await db
    .select({ id: suggestions.id })
    .from(suggestions)
    .where(eq(suggestions.id, suggestionId))
    .limit(1)

  if (!existingSuggestion) {
    notFound('Sugestão não encontrada.')
  }

  const [existingVote] = await db
    .select()
    .from(suggestionVotes)
    .where(
      and(
        eq(suggestionVotes.suggestionId, suggestionId),
        eq(suggestionVotes.userId, userId),
      ),
    )
    .limit(1)

  if (existingVote) {
    await db.delete(suggestionVotes).where(eq(suggestionVotes.id, existingVote.id))
  } else {
    await db.insert(suggestionVotes).values({
      id: randomUUID(),
      suggestionId,
      userId,
      createdAt: new Date().toISOString(),
    })
  }

  const allVotes = await db
    .select({ id: suggestionVotes.id })
    .from(suggestionVotes)
    .where(eq(suggestionVotes.suggestionId, suggestionId))

  return {
    suggestionId,
    votedByMe: !existingVote,
    votesCount: allVotes.length,
  }
}

export async function updateSuggestion(
  userId: string,
  suggestionId: string,
  payload: {
    title?: string
    description?: string
    category?: string
    status?: string
    adminNote?: string | null
  },
) {
  await assertFeatureFlagEnabled('suggestions', 'O mural de Sugestões', userId)
  const viewer = await getUserOrThrow(userId)
  const isAdmin = Boolean(viewer.isAdmin)

  const [current] = await db
    .select()
    .from(suggestions)
    .where(eq(suggestions.id, suggestionId))
    .limit(1)

  if (!current) {
    notFound('Sugestão não encontrada.')
  }

  const isOwner = current.userId === userId
  if (!isOwner && !isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Você só pode editar suas próprias sugestões.',
      data: { message: 'Você só pode editar suas próprias sugestões.' },
    })
  }

  const updates: Partial<typeof suggestions.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  }

  if (payload.title !== undefined) {
    const t = payload.title.trim()
    if (t.length < 3 || t.length > 120) {
      badRequest('Informe um título entre 3 e 120 caracteres.')
    }
    updates.title = t
  }

  if (payload.description !== undefined) {
    const d = payload.description.trim()
    if (d.length < 5 || d.length > 1500) {
      badRequest('Descreva sua sugestão com pelo menos 5 caracteres (máximo 1500).')
    }
    updates.description = d
  }

  if (payload.category !== undefined) {
    const cat = payload.category.trim() as SuggestionCategory
    if (!VALID_SUGGESTION_CATEGORIES.includes(cat)) {
      badRequest('Categoria inválida.')
    }
    updates.category = cat
  }

  if (payload.status !== undefined || payload.adminNote !== undefined) {
    if (!isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Apenas administradores podem alterar o status oficial.',
        data: { message: 'Apenas administradores podem alterar o status oficial.' },
      })
    }

    if (payload.status !== undefined) {
      const st = payload.status.trim() as SuggestionStatus
      if (!VALID_SUGGESTION_STATUSES.includes(st)) {
        badRequest('Status inválido.')
      }
      updates.status = st
    }

    if (payload.adminNote !== undefined) {
      const note = payload.adminNote ? payload.adminNote.trim() : ''
      updates.adminNote = note ? note.slice(0, 600) : null
    }
  }

  await db.update(suggestions).set(updates).where(eq(suggestions.id, suggestionId))

  const list = await listSuggestionsForViewer(userId)
  return list.find((item) => item.id === suggestionId) ?? null
}

export async function deleteSuggestion(userId: string, suggestionId: string) {
  await assertFeatureFlagEnabled('suggestions', 'O mural de Sugestões', userId)
  const viewer = await getUserOrThrow(userId)

  const [current] = await db
    .select()
    .from(suggestions)
    .where(eq(suggestions.id, suggestionId))
    .limit(1)

  if (!current) {
    notFound('Sugestão não encontrada.')
  }

  if (current.userId !== userId && !viewer.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Você só pode remover suas próprias sugestões.',
      data: { message: 'Você só pode remover suas próprias sugestões.' },
    })
  }

  await db.delete(suggestions).where(eq(suggestions.id, suggestionId))
  return { deleted: true }
}
