<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import DashboardSidebar from '@/components/dashboard/DashboardSidebar.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useThemeStore } from '@/stores/theme/theme.store'
import { useToastStore } from '@/stores/toast/toast.store'
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HeartHandshake,
  Home,
  Menu,
  Moon,
  Sun,
} from 'lucide-vue-next'

const config = useRuntimeConfig()
const appVersion = config.public.appVersion || '1.0.0'
const STORAGE_KEY = 'dp-sidebar-collapsed'

const sidebarCollapsed = ref(false)
const mobileOpen = ref(false)
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const toastStore = useToastStore()
const { isDark, hideValues } = storeToRefs(themeStore)
const { isPremium } = storeToRefs(authStore)

function checkRouteModuleAccess(path: string) {
  if (!authStore.profileLoaded) return
  if (!authStore.isPremium && path !== '/profile' && !path.startsWith('/suggestions')) {
    router.replace('/profile')
    return
  }
  const flags = authStore.featureFlags
  if (path.startsWith('/cards') && flags.cards === false) {
    toastStore.error('O módulo de Cartões está bloqueado no momento.')
    router.replace('/')
  } else if (path.startsWith('/accounts') && flags.accounts === false) {
    toastStore.error('O módulo de Dinheiro Guardado está bloqueado no momento.')
    router.replace('/')
  } else if (path.startsWith('/monthly-control') && flags.monthly_control === false) {
    toastStore.error('O módulo de Contas Fixas está bloqueado no momento.')
    router.replace('/')
  } else if (path.startsWith('/debts') && flags.debts === false) {
    toastStore.error('O módulo de Dívidas & Parcelas está bloqueado no momento.')
    router.replace('/')
  } else if (path.startsWith('/agenda') && flags.agenda === false) {
    toastStore.error('O módulo de Agenda está bloqueado no momento.')
    router.replace('/')
  } else if (path.startsWith('/notifications') && !authStore.telegramRemindersEnabled) {
    toastStore.error('O módulo de Avisos no Telegram não está habilitado para sua conta.')
    router.replace('/')
  } else if (path.startsWith('/suggestions') && flags.suggestions === false) {
    toastStore.error('O mural de Sugestões está bloqueado no momento.')
    router.replace(authStore.isPremium ? '/' : '/profile')
  } else if (
    path.startsWith('/shopping') &&
    (flags.shopping_list === false || authStore.hiddenModules.includes('shopping_list'))
  ) {
    toastStore.error('O módulo de Lista de Compras não está habilitado no momento.')
    router.replace('/')
  } else if (
    path.startsWith('/chores') &&
    (flags.chores === false || authStore.hiddenModules.includes('chores'))
  ) {
    toastStore.error('O módulo de Afazeres da Casa não está habilitado no momento.')
    router.replace('/')
  } else if (
    path.startsWith('/meals') &&
    (flags.meal_plan === false || authStore.hiddenModules.includes('meal_plan'))
  ) {
    toastStore.error('O módulo de Cardápio da Semana não está habilitado no momento.')
    router.replace('/')
  } else if (
    path.startsWith('/vehicles') &&
    (flags.vehicles === false || authStore.hiddenModules.includes('vehicles'))
  ) {
    toastStore.error('O módulo de Histórico do Carro não está habilitado no momento.')
    router.replace('/')
  }
}

onMounted(async () => {
  sidebarCollapsed.value = localStorage.getItem(STORAGE_KEY) === '1'
  if (!authStore.profileLoaded) {
    await authStore.fetchProfile()
  }
  checkRouteModuleAccess(route.path)
})

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
    checkRouteModuleAccess(route.path)
  },
)

// Com o menu aberto no celular, o fundo não deve rolar (o iOS rola a página por trás)
watch(mobileOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
})

onUnmounted(() => {
  document.body.style.overflow = ''
})

function toggleCollapse() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  localStorage.setItem(STORAGE_KEY, sidebarCollapsed.value ? '1' : '0')
}

const isHome = computed(() => route.path === '/')

interface BreadcrumbItem {
  label: string
  to?: string
}

const breadcrumbs = computed<BreadcrumbItem[]>(() => {
  const path = route.path
  if (path === '/') return [{ label: 'Início (Mês)' }]

  const items: BreadcrumbItem[] = [{ label: 'Início (Mês)', to: '/' }]

  if (path.startsWith('/incomes')) {
    items.push({ label: 'Entradas do Mês' })
  } else if (path.startsWith('/expenses')) {
    items.push({ label: 'Gastos Pontuais' })
  } else if (path.startsWith('/debts')) {
    items.push({ label: 'Financiamentos & Parcelas' })
  } else if (path.startsWith('/invoices')) {
    items.push({ label: 'Análise de Faturas' })
  } else if (path.startsWith('/monthly-control')) {
    items.push({ label: 'Contas Fixas' })
  } else if (path.startsWith('/agenda')) {
    items.push({ label: 'Agenda de Vencimentos' })
  } else if (path.startsWith('/notifications')) {
    items.push({ label: 'Avisos no Telegram' })
  } else if (path.startsWith('/suggestions')) {
    items.push({ label: 'Sugestões & Ideias' })
  } else if (path.startsWith('/shopping')) {
    items.push({ label: 'Casa & Rotina · Lista de Compras' })
  } else if (path.startsWith('/chores')) {
    items.push({ label: 'Casa & Rotina · Afazeres da Casa' })
  } else if (path.startsWith('/meals')) {
    items.push({ label: 'Casa & Rotina · Cardápio da Semana' })
  } else if (path.startsWith('/vehicles')) {
    items.push({ label: 'Casa & Rotina · Histórico do Carro' })
  } else if (path.startsWith('/history')) {
    items.push({ label: 'Histórico' })
  } else if (path.startsWith('/goals')) {
    items.push({ label: 'Metas de Poupança' })
  } else if (path.startsWith('/cards')) {
    if (path === '/cards') {
      items.push({ label: 'Cartões' })
    } else {
      items.push({ label: 'Cartões', to: '/cards' })
      if (path.includes('/faturas')) items.push({ label: 'Faturas do Cartão' })
      else if (path.includes('/novo')) items.push({ label: 'Novo Cartão' })
      else if (path.includes('/editar')) items.push({ label: 'Editar Cartão' })
    }
  } else if (path.startsWith('/accounts')) {
    if (path === '/accounts') {
      items.push({ label: 'Dinheiro Guardado & CDBs' })
    } else {
      items.push({ label: 'Dinheiro Guardado & CDBs', to: '/accounts' })
      if (path.includes('/novo')) items.push({ label: 'Nova Conta' })
      else if (path.includes('/editar')) items.push({ label: 'Editar Conta' })
    }
  } else if (path.startsWith('/budgets')) {
    if (path === '/budgets') {
      items.push({ label: 'Orçamentos' })
    } else {
      items.push({ label: 'Orçamentos', to: '/budgets' })
      if (path.includes('/novo')) items.push({ label: 'Novo Orçamento' })
      else if (path.includes('/editar')) items.push({ label: 'Editar Orçamento' })
    }
  } else if (path.startsWith('/profile')) {
    items.push({ label: 'Perfil & Casal' })
  } else if (path.startsWith('/admin/users')) {
    items.push({ label: 'Usuários & Features (Admin)' })
  } else if (path.startsWith('/movements')) {
    items.push({ label: 'Movimentações' })
  } else {
    items.push({ label: 'Página' })
  }

  return items
})

function handleGoBack() {
  const crumbs = breadcrumbs.value
  if (crumbs.length > 2 && crumbs[crumbs.length - 2]?.to) {
    router.push(crumbs[crumbs.length - 2].to!)
    return
  }
  router.push('/')
}
</script>

<template>
  <div class="dashboard-shell" :class="{ 'dashboard-shell--collapsed': sidebarCollapsed }">
    <DashboardSidebar
      :collapsed="sidebarCollapsed"
      :mobile-open="mobileOpen"
      @toggle-collapse="toggleCollapse"
    />

    <div
      v-if="mobileOpen"
      class="dashboard-shell__backdrop"
      aria-hidden="true"
      @click="mobileOpen = false"
    />

    <div class="dashboard-shell__main">
      <!-- Barra Superior Fixa no Mobile: Menu à esquerda · DuoPact centralizado · Ações à direita -->
      <header class="mobile-bar">
        <div class="flex items-center justify-start">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground shadow-2xs transition-colors active:bg-accent"
            aria-label="Abrir menu lateral"
            title="Abrir menu"
            @click="mobileOpen = !mobileOpen"
          >
            <Menu class="h-4 w-4 text-primary" />
            <span>Menu</span>
          </button>
        </div>

        <RouterLink
          to="/"
          class="flex items-center justify-center gap-2 rounded-lg py-1 px-2 transition-opacity active:opacity-75"
        >
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
            <HeartHandshake class="h-3.5 w-3.5" />
          </div>
          <span class="mobile-bar__title">DuoPact</span>
        </RouterLink>

        <div class="flex items-center justify-end gap-0.5">
          <button
            v-if="isPremium"
            type="button"
            class="mobile-bar__icon-btn"
            :aria-label="hideValues ? 'Mostrar valores' : 'Ocultar valores'"
            :title="hideValues ? 'Mostrar valores' : 'Ocultar valores'"
            @click="themeStore.togglePrivacy()"
          >
            <EyeOff v-if="hideValues" class="h-4 w-4 text-primary" />
            <Eye v-else class="h-4 w-4" />
          </button>

          <button
            type="button"
            class="mobile-bar__icon-btn"
            :aria-label="isDark ? 'Modo claro' : 'Modo escuro'"
            @click="themeStore.toggle()"
          >
            <Sun v-if="isDark" class="h-4 w-4" />
            <Moon v-else class="h-4 w-4" />
          </button>
        </div>
      </header>

      <!-- Top Bar com Botão Voltar + Breadcrumb + Olhinho em todas as páginas internas -->
      <div
        v-if="!isHome && isPremium"
        class="md:sticky md:top-0 z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"
      >
        <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <div class="flex items-center gap-3 min-w-0">
            <Button
              variant="outline"
              size="xs"
              class="gap-1.5 shrink-0"
              @click="handleGoBack"
            >
              <ArrowLeft class="h-3.5 w-3.5" />
              <span>Voltar</span>
            </Button>

            <nav aria-label="Breadcrumb" class="flex items-center gap-1.5 text-xs min-w-0 overflow-hidden">
              <template v-for="(crumb, idx) in breadcrumbs" :key="idx">
                <ChevronRight
                  v-if="idx > 0"
                  class="h-3.5 w-3.5 shrink-0 text-muted-foreground/60"
                />
                <RouterLink
                  v-if="crumb.to"
                  :to="crumb.to"
                  class="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors truncate"
                >
                  <Home v-if="idx === 0" class="h-3 w-3 shrink-0" />
                  <span>{{ crumb.label }}</span>
                </RouterLink>
                <span
                  v-else
                  class="font-semibold text-foreground truncate"
                >
                  {{ crumb.label }}
                </span>
              </template>
            </nav>
          </div>

          <button
            type="button"
            class="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            :title="hideValues ? 'Mostrar valores' : 'Ocultar valores'"
            @click="themeStore.togglePrivacy()"
          >
            <EyeOff v-if="hideValues" class="h-3.5 w-3.5 text-primary" />
            <Eye v-else class="h-3.5 w-3.5" />
            <span>{{ hideValues ? 'Valores ocultos' : 'Ocultar valores' }}</span>
          </button>
        </div>
      </div>

      <div class="dashboard-shell__content">
        <RouterView v-slot="{ Component }">
          <Transition name="dp-page" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </div>

      <footer class="dashboard-footer flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border/60 px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-[11px] text-muted-foreground">
        <div>
          <span>DuoPact Finanças a dois</span>
          <span class="mx-1.5">•</span>
          <span class="font-mono font-medium">v{{ appVersion }}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <Sun class="h-3.5 w-3.5" aria-hidden="true" />
          <Switch
            :model-value="isDark"
            aria-label="Tema escuro"
            @update:model-value="themeStore.setTheme($event ? 'dark' : 'light')"
          />
          <Moon class="h-3.5 w-3.5" aria-hidden="true" />
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.dashboard-shell {
  display: flex;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--color-background);
}

@media (min-width: 768px) {
  .dashboard-shell__main {
    margin-left: 15rem;
    transition: margin-left 0.2s ease;
  }

  .dashboard-shell--collapsed .dashboard-shell__main {
    margin-left: 4.25rem;
  }
}

.dashboard-shell__backdrop {
  display: none;
}

.dashboard-shell__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.mobile-bar {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-shrink: 0;
  padding: 0.6rem 1rem;
  border-bottom: 1px solid var(--dp-border);
  background: var(--color-background-soft);
}

.mobile-bar__icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.15rem;
  height: 2.15rem;
  border: none;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--dp-text-secondary);
  cursor: pointer;
}

.mobile-bar__icon-btn:hover {
  background: var(--dp-surface);
  color: var(--dp-text-primary);
}

.mobile-bar__title {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--dp-text-primary);
}

.dashboard-shell__content {
  flex: 1;
  min-width: 0;
}

@media (max-width: 767px) {
  .dashboard-shell__backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgba(0, 0, 0, 0.45);
  }

  .mobile-bar {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    position: sticky;
    top: 0;
    z-index: 30;
    padding-top: calc(0.6rem + env(safe-area-inset-top));
    background: hsl(var(--card) / 0.94);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
}
</style>
