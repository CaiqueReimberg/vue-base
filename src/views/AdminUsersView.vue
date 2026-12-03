<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  usersApi,
  type AdminUserItem,
  type SystemFeatureFlagItem,
  type SystemFeatureMode,
} from '@/api/users.api'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useToastStore } from '@/stores/toast/toast.store'
import {
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  FileSpreadsheet,
  Lock,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-vue-next'

const authStore = useAuthStore()
const toastStore = useToastStore()
const router = useRouter()

const loading = ref(true)
const usersList = ref<AdminUserItem[]>([])
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const totalPages = ref(1)
const activeLast24hCount = ref(0)
const sortBy = ref<'last_access' | 'created_at'>('last_access')
const searchQuery = ref('')
const updatingUserId = ref<string | null>(null)

const loadingFeatures = ref(true)
const systemFeatures = ref<SystemFeatureFlagItem[]>([])
const updatingFeatureKey = ref<string | null>(null)

function formatDateBr(iso: string) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  } catch {
    return iso.slice(0, 10)
  }
}

function isAccessedRecently(iso?: string | null, windowMinutes = 20): boolean {
  if (!iso) return false
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return false
  return Date.now() - t <= windowMinutes * 60 * 1000
}

function isAccessedInLast24h(iso?: string | null): boolean {
  if (!iso) return false
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return false
  return Date.now() - t <= 24 * 60 * 60 * 1000
}

function formatLastAccessLabel(iso?: string | null): string {
  if (!iso) return 'Sem acesso registrado'
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return 'Sem acesso registrado'

  const d = new Date(t)
  const datePart = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timePart = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })

  const diffMin = Math.max(0, Math.floor((Date.now() - t) / 60000))
  if (diffMin < 2) return `Agora há pouco · ${timePart}`
  if (diffMin < 60) return `Há ${diffMin} min · ${timePart}`

  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `Há ${diffHours}h · ${datePart} às ${timePart}`

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return `Há 1 dia · ${datePart} às ${timePart}`
  if (diffDays <= 7) return `Há ${diffDays} dias · ${datePart} às ${timePart}`

  return `${datePart} às ${timePart}`
}

async function fetchSystemFeatures() {
  loadingFeatures.value = true
  try {
    systemFeatures.value = await usersApi.listSystemFeatures()
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Não foi possível carregar as funcionalidades do sistema.',
    )
  } finally {
    loadingFeatures.value = false
  }
}

function getFeatureMode(feat: SystemFeatureFlagItem): SystemFeatureMode {
  if (feat.mode) return feat.mode
  if (!feat.enabled) return 'disabled'
  if (feat.adminOnly) return 'admin_only'
  return 'all'
}

async function setSystemFeatureMode(feat: SystemFeatureFlagItem, mode: SystemFeatureMode) {
  if (updatingFeatureKey.value || getFeatureMode(feat) === mode) return
  updatingFeatureKey.value = feat.key
  try {
    const updated = await usersApi.updateSystemFeature(feat.key, mode)
    systemFeatures.value = systemFeatures.value.map((f) =>
      f.key === updated.key ? updated : f,
    )
    await authStore.fetchProfile()
    const modeLabel =
      mode === 'all'
        ? 'liberado para todos'
        : mode === 'admin_only'
          ? 'liberado somente para Admins'
          : 'bloqueado no sistema'
    toastStore.success(`Módulo "${updated.label}" ${modeLabel}!`)
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Erro ao atualizar funcionalidade.',
    )
  } finally {
    updatingFeatureKey.value = null
  }
}

async function fetchUsers(targetPage = page.value) {
  loading.value = true
  try {
    const res = await usersApi.listAdminUsers({
      page: targetPage,
      pageSize: pageSize.value,
      search: searchQuery.value.trim() || undefined,
      sort: sortBy.value,
    })
    usersList.value = res.items
    page.value = res.page
    total.value = res.total
    totalPages.value = res.totalPages
    activeLast24hCount.value = res.activeLast24hCount ?? 0
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Não foi possível carregar a lista de usuários.',
    )
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  page.value = 1
  fetchUsers(1)
}

function setSortMode(nextSort: 'last_access' | 'created_at') {
  if (sortBy.value === nextSort) return
  sortBy.value = nextSort
  page.value = 1
  fetchUsers(1)
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return
  fetchUsers(nextPage)
}

async function togglePremiumFlag(user: AdminUserItem) {
  if (updatingUserId.value) return
  updatingUserId.value = user.id
  const nextVal = !user.isPremium
  try {
    const updated = await usersApi.updateAdminUserFlags(user.id, {
      isPremium: nextVal,
    })
    usersList.value = usersList.value.map((u) => (u.id === updated.id ? updated : u))
    if (updated.id === authStore.currentUserId) {
      await authStore.fetchProfile()
    }
    toastStore.success(
      nextVal
        ? `Acesso Premium liberado para ${updated.email}`
        : `Acesso Premium removido de ${updated.email} (restrito ao perfil)`,
    )
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Erro ao atualizar status Premium do usuário.',
    )
  } finally {
    updatingUserId.value = null
  }
}

async function toggleInvoiceFeature(user: AdminUserItem) {
  if (updatingUserId.value) return
  updatingUserId.value = user.id
  const nextVal = !user.invoiceAnalysisEnabled
  try {
    const updated = await usersApi.updateAdminUserFlags(user.id, {
      invoiceAnalysisEnabled: nextVal,
    })
    usersList.value = usersList.value.map((u) => (u.id === updated.id ? updated : u))
    if (updated.id === authStore.currentUserId) {
      await authStore.fetchProfile()
    }
    toastStore.success(
      nextVal
        ? `Análise de Faturas liberada para ${updated.email}`
        : `Análise de Faturas desativada para ${updated.email}`,
    )
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Erro ao atualizar permissão do usuário.',
    )
  } finally {
    updatingUserId.value = null
  }
}

async function toggleTelegramFeature(user: AdminUserItem) {
  if (updatingUserId.value) return
  updatingUserId.value = user.id
  const nextVal = !user.telegramEnabled
  try {
    const updated = await usersApi.updateAdminUserFlags(user.id, {
      telegramEnabled: nextVal,
    })
    usersList.value = usersList.value.map((u) => (u.id === updated.id ? updated : u))
    if (updated.id === authStore.currentUserId) {
      await authStore.fetchProfile()
    }
    toastStore.success(
      nextVal
        ? `Avisos no Telegram liberados para ${updated.email}`
        : `Avisos no Telegram desativados para ${updated.email}`,
    )
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Erro ao atualizar permissão do Telegram.',
    )
  } finally {
    updatingUserId.value = null
  }
}

async function toggleAdminFlag(user: AdminUserItem) {
  if (updatingUserId.value) return
  if (user.id === authStore.currentUserId && user.isAdmin) {
    toastStore.error('Você não pode remover o seu próprio acesso de administrador.')
    return
  }
  updatingUserId.value = user.id
  const nextVal = !user.isAdmin
  try {
    const updated = await usersApi.updateAdminUserFlags(user.id, {
      isAdmin: nextVal,
    })
    usersList.value = usersList.value.map((u) => (u.id === updated.id ? updated : u))
    toastStore.success(
      nextVal
        ? `Permissão de Admin concedida para ${updated.email}`
        : `Permissão de Admin removida de ${updated.email}`,
    )
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Erro ao atualizar permissão de administrador.',
    )
  } finally {
    updatingUserId.value = null
  }
}

onMounted(async () => {
  if (!authStore.profileLoaded) {
    await authStore.fetchProfile()
  }
  if (!authStore.isAdmin) {
    toastStore.error('Acesso restrito a administradores.')
    router.replace('/')
    return
  }
  fetchSystemFeatures()
  fetchUsers(1)
})
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
    <!-- Cabeçalho -->
    <header class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground">
            Gestão de Usuários e Features
          </h1>
          <Badge variant="default" class="text-[10px] px-2 py-0.5">
            Admin
          </Badge>
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground">
          Visualize todos os usuários cadastrados e habilite recursos e permissões em tempo real.
        </p>
      </div>

      <!-- Busca por email ou nome -->
      <form class="flex items-center gap-2" @submit.prevent="handleSearch">
        <div class="relative">
          <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Buscar por email ou nome..."
            class="flex h-9 w-64 rounded-lg border border-input bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <Button type="submit" size="sm" variant="secondary">
          Buscar
        </Button>
      </form>
    </header>

    <!-- Card 1: Controle Global de Módulos e Funcionalidades do Sistema -->
    <Card>
      <CardHeader class="border-b border-border py-3.5 px-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <SlidersHorizontal class="h-4 w-4 text-primary" />
            <CardTitle class="text-sm font-semibold">
              Módulos e Funcionalidades do Sistema
            </CardTitle>
          </div>
          <CardDescription class="text-xs">
            Ligue ou bloqueie módulos inteiros do menu e da aplicação
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent class="p-5">
        <div v-if="loadingFeatures" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton v-for="n in 6" :key="n" class="h-20 w-full rounded-xl" />
        </div>

        <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="feat in systemFeatures"
            :key="feat.key"
            class="flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-left transition-all"
            :class="
              getFeatureMode(feat) === 'all'
                ? 'border-emerald-500/35 bg-emerald-500/5'
                : getFeatureMode(feat) === 'admin_only'
                  ? 'border-amber-500/35 bg-amber-500/5'
                  : 'border-border bg-muted/30 opacity-85'
            "
          >
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2 w-full">
                <span class="text-xs font-bold text-foreground truncate">
                  {{ feat.label }}
                </span>
                <Badge
                  :variant="
                    getFeatureMode(feat) === 'all'
                      ? 'success'
                      : getFeatureMode(feat) === 'admin_only'
                        ? 'warning'
                        : 'secondary'
                  "
                  class="text-[10px] px-1.5 py-0 shrink-0 gap-1"
                >
                  <Check v-if="getFeatureMode(feat) === 'all'" class="h-2.5 w-2.5" />
                  <ShieldCheck v-else-if="getFeatureMode(feat) === 'admin_only'" class="h-2.5 w-2.5" />
                  <Lock v-else class="h-2.5 w-2.5" />
                  <span>
                    {{
                      getFeatureMode(feat) === 'all'
                        ? 'Todos'
                        : getFeatureMode(feat) === 'admin_only'
                          ? 'Só Admins'
                          : 'Bloqueado'
                    }}
                  </span>
                </Badge>
              </div>

              <p class="text-[11px] text-muted-foreground line-clamp-2">
                {{ feat.description }}
              </p>
            </div>

            <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted/70 p-0.5">
              <button
                type="button"
                class="rounded-md py-1 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="
                  getFeatureMode(feat) === 'all'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingFeatureKey === feat.key"
                @click="setSystemFeatureMode(feat, 'all')"
              >
                Todos
              </button>

              <button
                type="button"
                class="rounded-md py-1 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="
                  getFeatureMode(feat) === 'admin_only'
                    ? 'bg-amber-500 text-zinc-950 shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingFeatureKey === feat.key"
                @click="setSystemFeatureMode(feat, 'admin_only')"
              >
                Só Admin
              </button>

              <button
                type="button"
                class="rounded-md py-1 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="
                  getFeatureMode(feat) === 'disabled'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingFeatureKey === feat.key"
                @click="setSystemFeatureMode(feat, 'disabled')"
              >
                Off
              </button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Card 2: Lista Paginada de Usuários -->
    <Card>
      <CardHeader class="flex flex-col gap-3 border-b border-border py-3.5 px-5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap items-center gap-2">
          <Users class="h-4 w-4 text-primary" />
          <CardTitle class="text-sm font-semibold">
            Usuários Cadastrados
          </CardTitle>
          <Badge variant="secondary">{{ total }}</Badge>
          <Badge variant="outline" class="gap-1.5 text-[11px] border-primary/35 text-primary">
            <span class="h-1.5 w-1.5 rounded-full bg-primary" />
            {{ activeLast24hCount }} {{ activeLast24hCount === 1 ? 'ativo nas últimas 24h' : 'ativos nas últimas 24h' }}
          </Badge>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <div class="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors"
              :class="
                sortBy === 'last_access'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="setSortMode('last_access')"
            >
              Último acesso
            </button>
            <button
              type="button"
              class="rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors"
              :class="
                sortBy === 'created_at'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="setSortMode('created_at')"
            >
              Cadastro
            </button>
          </div>

          <CardDescription class="text-xs">
            Página {{ page }} de {{ totalPages }}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent class="p-0">
        <!-- Skeleton Loader -->
        <div v-if="loading" class="divide-y divide-border">
          <div
            v-for="n in 5"
            :key="n"
            class="flex items-center justify-between gap-4 px-5 py-4"
          >
            <div class="space-y-1.5">
              <Skeleton class="h-4 w-48" />
              <Skeleton class="h-3 w-32" />
            </div>
            <div class="flex items-center gap-2">
              <Skeleton class="h-8 w-36 rounded-lg" />
              <Skeleton class="h-8 w-24 rounded-lg" />
            </div>
          </div>
        </div>

        <!-- Empty State -->
        <div
          v-else-if="usersList.length === 0"
          class="flex flex-col items-center justify-center py-12 text-center"
        >
          <p class="text-sm font-medium text-foreground">
            Nenhum usuário encontrado
          </p>
          <p class="mt-0.5 text-xs text-muted-foreground">
            Tente ajustar o termo de busca acima.
          </p>
        </div>

        <!-- Lista de Usuários -->
        <ul v-else class="divide-y divide-border" role="list">
          <li
            v-for="u in usersList"
            :key="u.id"
            class="flex flex-col justify-between gap-4 px-5 py-4 hover:bg-muted/30 sm:flex-row sm:items-center"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-semibold text-foreground truncate">
                  {{ u.email }}
                </span>
                <Badge v-if="u.isAdmin" variant="default" class="text-[10px] px-1.5 py-0">
                  Admin
                </Badge>
                <Badge
                  v-if="u.isPremium"
                  variant="warning"
                  class="gap-1 text-[10px] px-1.5 py-0"
                >
                  <Crown class="h-2.5 w-2.5" />
                  Premium
                </Badge>
                <Badge
                  v-else-if="!u.isAdmin"
                  variant="outline"
                  class="text-[10px] px-1.5 py-0 text-muted-foreground"
                >
                  Somente perfil
                </Badge>
                <Badge v-if="u.hasPartner" variant="secondary" class="text-[10px] px-1.5 py-0">
                  Em casal
                </Badge>
                <Badge v-if="u.telegramConnected" variant="success" class="gap-1 text-[10px] px-1.5 py-0">
                  <Send class="h-2.5 w-2.5" />
                  <span>Telegram vinculado</span>
                </Badge>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span v-if="u.name">{{ u.name }} ·</span>
                <span>Cadastrado em {{ formatDateBr(u.createdAt) }} ·</span>
                <span
                  class="inline-flex items-center gap-1.5 font-medium"
                  :class="
                    isAccessedRecently(u.lastAccessAt)
                      ? 'text-primary font-semibold'
                      : isAccessedInLast24h(u.lastAccessAt)
                        ? 'text-foreground'
                        : 'text-muted-foreground'
                  "
                >
                  <span
                    v-if="isAccessedRecently(u.lastAccessAt)"
                    class="h-2 w-2 rounded-full bg-primary animate-pulse"
                  />
                  <Clock v-else class="h-3 w-3 opacity-80" />
                  <span>Último acesso: {{ formatLastAccessLabel(u.lastAccessAt) }}</span>
                </span>
              </div>
            </div>

            <!-- Botões de Toggle de Feature Flags -->
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <!-- Flag: Premium (acesso completo ao app vs somente perfil) -->
              <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
                :class="
                  u.isPremium
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingUserId === u.id"
                title="Controla quem pode usar os módulos financeiros (sem Premium o usuário só vê o próprio perfil)"
                @click="togglePremiumFlag(u)"
              >
                <Crown class="h-3.5 w-3.5" />
                <span>Premium</span>
                <span
                  class="flex h-4 w-4 items-center justify-center rounded-full"
                  :class="
                    u.isPremium
                      ? 'bg-amber-500 text-white'
                      : 'border border-muted-foreground/40'
                  "
                >
                  <Check v-if="u.isPremium" class="h-2.5 w-2.5" />
                </span>
              </button>

              <!-- Feature Flag: Análise de Faturas -->
              <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
                :class="
                  u.invoiceAnalysisEnabled
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingUserId === u.id"
                @click="toggleInvoiceFeature(u)"
              >
                <FileSpreadsheet class="h-3.5 w-3.5" />
                <span>Análise de Faturas</span>
                <span
                  class="flex h-4 w-4 items-center justify-center rounded-full"
                  :class="
                    u.invoiceAnalysisEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'border border-muted-foreground/40'
                  "
                >
                  <Check v-if="u.invoiceAnalysisEnabled" class="h-2.5 w-2.5" />
                </span>
              </button>

              <!-- Feature Flag: Avisos no Telegram -->
              <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
                :class="
                  u.telegramEnabled
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingUserId === u.id"
                title="Libera a sessão de Avisos no Telegram para este usuário"
                @click="toggleTelegramFeature(u)"
              >
                <BellRing class="h-3.5 w-3.5" />
                <span>Telegram</span>
                <span
                  class="flex h-4 w-4 items-center justify-center rounded-full"
                  :class="
                    u.telegramEnabled
                      ? 'bg-sky-600 text-white'
                      : 'border border-muted-foreground/40'
                  "
                >
                  <Check v-if="u.telegramEnabled" class="h-2.5 w-2.5" />
                </span>
              </button>

              <!-- Flag: Admin -->
              <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
                :class="
                  u.isAdmin
                    ? 'border-primary/40 bg-primary/10 text-primary font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                :disabled="updatingUserId === u.id || (u.id === authStore.currentUserId && u.isAdmin)"
                :title="
                  u.id === authStore.currentUserId
                    ? 'Sua conta atual de administrador'
                    : 'Alternar permissão de administrador'
                "
                @click="toggleAdminFlag(u)"
              >
                <ShieldCheck class="h-3.5 w-3.5" />
                <span>Admin</span>
                <span
                  class="flex h-4 w-4 items-center justify-center rounded-full"
                  :class="
                    u.isAdmin
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-muted-foreground/40'
                  "
                >
                  <Check v-if="u.isAdmin" class="h-2.5 w-2.5" />
                </span>
              </button>
            </div>
          </li>
        </ul>

        <!-- Rodapé de Paginação -->
        <div
          v-if="totalPages > 1"
          class="flex items-center justify-between border-t border-border px-5 py-3"
        >
          <span class="text-xs text-muted-foreground">
            Total de {{ total }} usuário(s)
          </span>

          <div class="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              :disabled="page <= 1 || loading"
              @click="goToPage(page - 1)"
            >
              <ChevronLeft class="h-3.5 w-3.5" />
              <span>Anterior</span>
            </Button>

            <span class="px-2 text-xs font-medium text-foreground">
              {{ page }} / {{ totalPages }}
            </span>

            <Button
              variant="outline"
              size="xs"
              :disabled="page >= totalPages || loading"
              @click="goToPage(page + 1)"
            >
              <span>Próxima</span>
              <ChevronRight class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
