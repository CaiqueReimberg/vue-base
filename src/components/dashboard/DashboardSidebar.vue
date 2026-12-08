<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useThemeStore } from '@/stores/theme/theme.store'
import { useAuthStore } from '@/stores/auth/auth.store'
import { storeToRefs } from 'pinia'
import {
  BarChart3,
  BellRing,
  Car,
  CheckSquare,
  Target,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HeartHandshake,
  Home,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Moon,
  PiggyBank,
  Scale,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sun,
  TrendingUp,
  UserCircle,
  UtensilsCrossed,
  Wallet,
} from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'

defineProps<{
  collapsed: boolean
  mobileOpen: boolean
}>()

const emit = defineEmits<{
  'toggle-collapse': []
}>()

type AppContext = 'finance' | 'home'

const CONTEXT_STORAGE_KEY = 'dp-active-context'

const router = useRouter()
const route = useRoute()
const config = useRuntimeConfig()
const appVersion = config.public.appVersion || '1.0.0'
const themeStore = useThemeStore()
const authStore = useAuthStore()
const { isDark, hideValues } = storeToRefs(themeStore)
const {
  invoiceAnalysisEnabled,
  telegramRemindersEnabled,
  isAdmin,
  isPremium,
  featureFlags,
  hiddenModules,
} = storeToRefs(authStore)

const activeContext = ref<AppContext>('finance')

onMounted(() => {
  const saved = localStorage.getItem(CONTEXT_STORAGE_KEY)
  if (saved === 'home' || saved === 'finance') {
    activeContext.value = saved
  }
  syncContextWithPath(route.path)
  if (!authStore.profileLoaded) {
    authStore.fetchProfile()
  }
})

interface NavItem {
  to: string
  label: string
  icon: any
  exact: boolean
  moduleKey: string | null
  requireInvoiceFlag: boolean
  requireTelegramFlag?: boolean
  allowNonPremium?: boolean
  requireAdmin: boolean
}

interface NavGroup {
  id: string
  context: 'finance' | 'home' | 'global'
  title: string
  items: NavItem[]
}

const rawNavGroups: NavGroup[] = [
  {
    id: 'month',
    context: 'finance',
    title: 'Visão do Mês',
    items: [
      { to: '/', label: 'Início (Mês)', icon: LayoutDashboard, exact: true, moduleKey: null, requireInvoiceFlag: false, requireAdmin: false },
      { to: '/incomes', label: 'Entradas do Mês', icon: TrendingUp, exact: false, moduleKey: null, requireInvoiceFlag: false, requireAdmin: false },
      { to: '/expenses', label: 'Gastos Pontuais', icon: ShoppingBag, exact: false, moduleKey: null, requireInvoiceFlag: false, requireAdmin: false },
      { to: '/agenda', label: 'Agenda de Vencimentos', icon: CalendarDays, exact: false, moduleKey: 'agenda', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/notifications', label: 'Avisos no Telegram', icon: BellRing, exact: false, moduleKey: 'telegram', requireInvoiceFlag: false, requireTelegramFlag: true, requireAdmin: false },
    ],
  },
  {
    id: 'commitments',
    context: 'finance',
    title: 'Compromissos',
    items: [
      { to: '/monthly-control', label: 'Contas Fixas', icon: ClipboardCheck, exact: false, moduleKey: 'monthly_control', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/debts', label: 'Parcelados & Dívidas', icon: Scale, exact: false, moduleKey: 'debts', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/invoices', label: 'Análise de Faturas', icon: FileSpreadsheet, exact: false, moduleKey: 'invoices', requireInvoiceFlag: true, requireAdmin: false },
      { to: '/cards', label: 'Cartões', icon: CreditCard, exact: false, moduleKey: 'cards', requireInvoiceFlag: false, requireAdmin: false },
    ],
  },
  {
    id: 'wealth',
    context: 'finance',
    title: 'Patrimônio & Evolução',
    items: [
      { to: '/accounts', label: 'Dinheiro Guardado (CDBs)', icon: PiggyBank, exact: false, moduleKey: 'accounts', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/goals', label: 'Metas de Poupança', icon: Target, exact: false, moduleKey: null, requireInvoiceFlag: false, requireAdmin: false },
      { to: '/history', label: 'Histórico', icon: BarChart3, exact: false, moduleKey: null, requireInvoiceFlag: false, requireAdmin: false },
    ],
  },
  {
    id: 'home_routine',
    context: 'home',
    title: 'Casa & Rotina',
    items: [
      { to: '/shopping', label: 'Lista de Compras', icon: ShoppingCart, exact: false, moduleKey: 'shopping_list', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/chores', label: 'Afazeres da Casa', icon: CheckSquare, exact: false, moduleKey: 'chores', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/meals', label: 'Cardápio da Semana', icon: UtensilsCrossed, exact: false, moduleKey: 'meal_plan', requireInvoiceFlag: false, requireAdmin: false },
      { to: '/vehicles', label: 'Histórico do Carro', icon: Car, exact: false, moduleKey: 'vehicles', requireInvoiceFlag: false, requireAdmin: false },
    ],
  },
  {
    id: 'feedback',
    context: 'global',
    title: 'Comunidade',
    items: [
      { to: '/suggestions', label: 'Sugestões & Ideias', icon: Lightbulb, exact: false, moduleKey: 'suggestions', requireInvoiceFlag: false, allowNonPremium: true, requireAdmin: false },
    ],
  },
  {
    id: 'admin',
    context: 'global',
    title: 'Administração',
    items: [
      { to: '/admin/users', label: 'Usuários & Features', icon: ShieldCheck, exact: false, moduleKey: null, requireInvoiceFlag: false, requireAdmin: true },
    ],
  },
]

function isItemAllowed(item: NavItem): boolean {
  if (item.requireAdmin) return isAdmin.value
  if (!isPremium.value && !item.allowNonPremium) return false
  if (item.moduleKey) {
    if (featureFlags.value[item.moduleKey] === false) return false
    if (hiddenModules.value.includes(item.moduleKey)) return false
  }
  if (item.requireInvoiceFlag && !invoiceAnalysisEnabled.value) return false
  if (item.requireTelegramFlag && !telegramRemindersEnabled.value) return false
  return true
}

const allowedHomeItems = computed(() =>
  rawNavGroups
    .filter((g) => g.context === 'home')
    .flatMap((g) => g.items.filter(isItemAllowed)),
)

const hasHomeContext = computed(() => isPremium.value && allowedHomeItems.value.length > 0)

const effectiveContext = computed<AppContext>(() => {
  if (activeContext.value === 'home' && hasHomeContext.value) return 'home'
  return 'finance'
})

const navGroups = computed(() =>
  rawNavGroups
    .filter((g) => g.context === effectiveContext.value || g.context === 'global')
    .map((group) => ({
      ...group,
      items: group.items.filter(isItemAllowed),
    }))
    .filter((group) => group.items.length > 0),
)

function isHomeRoutePath(path: string): boolean {
  return (
    path.startsWith('/shopping') ||
    path.startsWith('/chores') ||
    path.startsWith('/meals') ||
    path.startsWith('/vehicles') ||
    path.startsWith('/home')
  )
}

function syncContextWithPath(path: string) {
  if (isHomeRoutePath(path)) {
    activeContext.value = 'home'
    localStorage.setItem(CONTEXT_STORAGE_KEY, 'home')
  } else if (
    path === '/' ||
    path.startsWith('/incomes') ||
    path.startsWith('/expenses') ||
    path.startsWith('/agenda') ||
    path.startsWith('/notifications') ||
    path.startsWith('/monthly-control') ||
    path.startsWith('/debts') ||
    path.startsWith('/invoices') ||
    path.startsWith('/cards') ||
    path.startsWith('/accounts') ||
    path.startsWith('/goals') ||
    path.startsWith('/history') ||
    path.startsWith('/budgets') ||
    path.startsWith('/movements')
  ) {
    activeContext.value = 'finance'
    localStorage.setItem(CONTEXT_STORAGE_KEY, 'finance')
  }
}

watch(
  () => route.path,
  (nextPath) => {
    syncContextWithPath(nextPath)
  },
)

function switchContext(next: AppContext) {
  activeContext.value = next
  localStorage.setItem(CONTEXT_STORAGE_KEY, next)
  if (next === 'home') {
    const firstHome = allowedHomeItems.value[0]
    if (firstHome && !isHomeRoutePath(route.path)) {
      router.push(firstHome.to)
    }
  } else if (isHomeRoutePath(route.path)) {
    router.push('/')
  }
}

function toggleTheme() {
  themeStore.toggle()
}

function togglePrivacy() {
  themeStore.togglePrivacy()
}

function logout() {
  authStore.logout()
  router.push('/login')
}
</script>

<template>
  <aside
    class="sidebar border-r border-border bg-sidebar text-card-foreground"
    :class="{
      'sidebar--collapsed': collapsed,
      'sidebar--mobile-open': mobileOpen,
    }"
    aria-label="Menu principal"
  >
    <div class="sidebar__inner flex h-full flex-col justify-between gap-3 overflow-y-auto overscroll-contain p-3 md:gap-0 md:overflow-visible">
      <!-- Brand + Context Switcher + Grouped Navigation -->
      <div class="flex flex-col gap-3.5 md:min-h-0 md:flex-1">
        <div class="flex h-10 shrink-0 items-center gap-2.5 px-2">
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <HeartHandshake class="h-4 w-4" />
          </div>
          <div v-show="mobileOpen || !collapsed" class="flex flex-col leading-none">
            <span class="text-sm font-semibold tracking-tight text-foreground">DuoPact</span>
            <span class="text-[11px] text-muted-foreground">
              {{ effectiveContext === 'home' ? 'Casa & Rotina' : 'Finanças a dois' }}
            </span>
          </div>
        </div>

        <!-- Seletor de Contexto (Finanças vs Casa & Rotina) -->
        <div v-if="hasHomeContext" class="shrink-0">
          <!-- Expandido -->
          <div
            v-if="mobileOpen || !collapsed"
            class="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/60 p-1"
            role="tablist"
            aria-label="Alternar área do DuoPact"
          >
            <button
              type="button"
              role="tab"
              :aria-selected="effectiveContext === 'finance'"
              class="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all"
              :class="
                effectiveContext === 'finance'
                  ? 'bg-card text-foreground shadow-2xs dark:bg-secondary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="switchContext('finance')"
            >
              <Wallet class="h-3.5 w-3.5 shrink-0" :class="effectiveContext === 'finance' ? 'text-primary' : ''" />
              <span>Finanças</span>
            </button>

            <button
              type="button"
              role="tab"
              :aria-selected="effectiveContext === 'home'"
              class="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all"
              :class="
                effectiveContext === 'home'
                  ? 'bg-card text-foreground shadow-2xs dark:bg-secondary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="switchContext('home')"
            >
              <Home class="h-3.5 w-3.5 shrink-0" :class="effectiveContext === 'home' ? 'text-primary' : ''" />
              <span>Casa</span>
            </button>
          </div>

          <!-- Recolhido no Desktop -->
          <div v-else class="flex flex-col gap-1 rounded-xl border border-border bg-muted/50 p-1">
            <button
              type="button"
              title="Contexto: Finanças"
              class="flex h-7 w-full items-center justify-center rounded-lg transition-colors"
              :class="
                effectiveContext === 'finance'
                  ? 'bg-card text-primary shadow-2xs dark:bg-secondary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="switchContext('finance')"
            >
              <Wallet class="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Contexto: Casa & Rotina"
              class="flex h-7 w-full items-center justify-center rounded-lg transition-colors"
              :class="
                effectiveContext === 'home'
                  ? 'bg-card text-primary shadow-2xs dark:bg-secondary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="switchContext('home')"
            >
              <Home class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- Navigation por Categorias -->
        <nav class="space-y-4 pr-0.5 md:min-h-0 md:flex-1 md:overflow-y-auto" aria-label="Navegação">
          <div
            v-for="(group, groupIdx) in navGroups"
            :key="group.id"
            class="space-y-1"
          >
            <div
              v-if="mobileOpen || !collapsed"
              class="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/75 select-none"
            >
              {{ group.title }}
            </div>
            <div
              v-else-if="groupIdx > 0"
              class="mx-2 my-1.5 border-t border-border/60"
              aria-hidden="true"
            />

            <RouterLink
              v-for="item in group.items"
              :key="item.to"
              v-slot="{ href, navigate, isActive, isExactActive }"
              :to="item.to"
              custom
            >
              <a
                :href="href"
                :title="collapsed && !mobileOpen ? item.label : undefined"
                class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors"
                :class="
                  (item.exact ? isExactActive : isActive)
                    ? 'bg-secondary text-foreground font-semibold shadow-2xs dark:bg-primary dark:text-primary-foreground dark:shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                "
                @click.prevent="navigate()"
              >
                <component
                  :is="item.icon"
                  class="h-4 w-4 shrink-0"
                  :class="(item.exact ? isExactActive : isActive) ? 'text-primary dark:text-primary-foreground' : ''"
                  aria-hidden="true"
                />
                <span v-show="mobileOpen || !collapsed" class="truncate">{{ item.label }}</span>
              </a>
            </RouterLink>
          </div>
        </nav>
      </div>

      <!-- Footer -->
      <div class="space-y-1 border-t border-border pt-3">
        <RouterLink
          to="/profile"
          class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors"
          :class="
            route.name === 'profile'
              ? 'bg-secondary text-foreground font-semibold dark:bg-primary dark:text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          "
        >
          <UserCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span v-show="mobileOpen || !collapsed" class="truncate">
            {{ isPremium ? 'Perfil & Casal' : 'Meu Perfil' }}
          </span>
        </RouterLink>

        <button
          v-if="isPremium"
          type="button"
          class="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :title="hideValues ? 'Mostrar valores' : 'Ocultar valores (Modo Privacidade)'"
          @click="togglePrivacy"
        >
          <EyeOff v-if="hideValues" class="h-4 w-4 shrink-0 text-primary" />
          <Eye v-else class="h-4 w-4 shrink-0" />
          <span v-show="mobileOpen || !collapsed" class="truncate">
            {{ hideValues ? 'Valores ocultos' : 'Ocultar valores' }}
          </span>
        </button>

        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :title="isDark ? 'Usar tema claro' : 'Usar tema escuro'"
          @click="toggleTheme"
        >
          <Sun v-if="isDark" class="h-4 w-4 shrink-0" />
          <Moon v-else class="h-4 w-4 shrink-0" />
          <span v-show="mobileOpen || !collapsed" class="truncate">
            {{ isDark ? 'Modo claro' : 'Modo escuro' }}
          </span>
        </button>

        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
          title="Sair"
          @click="logout"
        >
          <LogOut class="h-4 w-4 shrink-0" />
          <span v-show="mobileOpen || !collapsed" class="truncate">Sair</span>
        </button>

        <div
          class="mt-1 flex items-center pt-1.5 border-t border-border/50"
          :class="mobileOpen || !collapsed ? 'justify-between px-2.5' : 'flex-col gap-1 justify-center'"
        >
          <span
            class="font-mono text-[10px] font-medium text-muted-foreground/80 select-none"
            :title="`DuoPact v${appVersion}`"
          >
            {{ `v${appVersion}` }}
          </span>

          <button
            type="button"
            class="collapse-toggle flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            :title="collapsed ? 'Expandir menu' : 'Recolher menu'"
            @click="emit('toggle-collapse')"
          >
            <ChevronRight v-if="collapsed" class="h-4 w-4" />
            <ChevronLeft v-else class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  flex-shrink: 0;
  width: 15rem;
  min-height: 100vh;
  min-height: 100dvh;
  transition: width 0.2s ease, transform 0.2s ease;
}

@media (min-width: 768px) {
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 30;
    height: 100vh;
    height: 100dvh;
  }

  .sidebar--collapsed {
    width: 4.25rem;
  }
}

@media (max-width: 767px) {
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 50;
    width: min(16rem, 86vw);
    min-height: 0;
    transform: translateX(-100%);
    box-shadow: 4px 0 24px rgba(0, 0, 0, 0.12);
  }

  /* Respeita o notch e a barra inferior do iPhone */
  .sidebar__inner {
    padding-top: calc(0.75rem + env(safe-area-inset-top));
    padding-bottom: calc(0.75rem + env(safe-area-inset-bottom));
  }

  .sidebar--mobile-open {
    transform: translateX(0);
  }

  .sidebar--collapsed {
    width: min(16rem, 86vw);
  }

  .collapse-toggle {
    display: none;
  }
}
</style>
