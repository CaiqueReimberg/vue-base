<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  categoriesApi,
  inferExpenseCategoryFromText,
  sortExpenseCategoriesForPicker,
  type CategoryItem,
} from '@/api/categories.api'
import { transactionsApi } from '@/api/transactions.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useDashboardStore } from '@/stores/dashboard/dashboard.store'
import { useToastStore } from '@/stores/toast/toast.store'
import type { Transaction } from '@/types/transaction'
import {
  currentReferenceMonth,
  formatCurrency,
  formatPeriodLabel,
  shiftReferenceMonth,
} from '@/utils/month'
import { isMyResource, ownerBadgeLabel, payerBadgeLabel } from '@/utils/owner'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Layers,
  Pencil,
  PieChart,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from 'lucide-vue-next'

const authStore = useAuthStore()
const dashboardStore = useDashboardStore()
const toastStore = useToastStore()

const selectedMonth = ref(dashboardStore.referenceMonth || currentReferenceMonth())
const periodLabel = computed(() => formatPeriodLabel(selectedMonth.value))
const hasPartner = computed(() => Boolean(authStore.profile?.partner))
const scopeFilter = ref<'individual' | 'shared'>('individual')
const activeCategoryFilter = ref<string | 'all'>('all')

const loading = ref(true)
const allMonthTransactions = ref<Transaction[]>([])
const expenseCategories = ref<CategoryItem[]>([])

// Drawer: Nova ou Editar Compra Pontual
const drawerOpen = ref(false)
const editingTx = ref<Transaction | null>(null)
const formDescription = ref('')
const formAmount = ref<number | ''>('')
const formDate = ref('')
const formCategoryId = ref('')
const formCategoryManual = ref(false)
const formIsShared = ref(false)
const savingForm = ref(false)

// Criar Categoria Personalizada Rápida
const newCatName = ref('')
const creatingCat = ref(false)
const showNewCatInput = ref(false)

const QUICK_SPOT_PRESETS = [
  'Padaria',
  'Mercado',
  'Almoço / Lanche',
  'Farmácia',
  'Transporte',
  'Lazer',
]

const quickCategoryChips = computed(() => expenseCategories.value.slice(0, 8))

function defaultDateForMonth(ym: string): string {
  const todayYm = currentReferenceMonth()
  if (ym === todayYm) {
    const d = new Date()
    return `${todayYm}-${String(d.getDate()).padStart(2, '0')}`
  }
  return `${ym}-01`
}

function formatBrShortDate(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

async function loadData() {
  loading.value = true
  try {
    const [txRes, cats] = await Promise.all([
      transactionsApi.list({
        type: 'expense',
        referenceMonth: selectedMonth.value,
        limit: 200,
      }),
      expenseCategories.value.length > 0
        ? Promise.resolve(expenseCategories.value)
        : categoriesApi.list('expense'),
    ])
    allMonthTransactions.value = txRes.data
    expenseCategories.value = sortExpenseCategoriesForPicker(cats)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao carregar gastos pontuais.')
  } finally {
    loading.value = false
  }
}

onMounted(() => loadData())

watch(selectedMonth, (ym) => {
  dashboardStore.referenceMonth = ym
  activeCategoryFilter.value = 'all'
  loadData()
})

watch(formDescription, (val) => {
  if (editingTx.value || formCategoryManual.value) return
  const inferred = inferExpenseCategoryFromText(expenseCategories.value, val)
  if (inferred) {
    formCategoryId.value = inferred
  }
})

function changeMonth(delta: number) {
  selectedMonth.value = shiftReferenceMonth(selectedMonth.value, delta)
}

function goCurrentMonth() {
  selectedMonth.value = currentReferenceMonth()
}

// Filtra apenas gastos pontuais/avulsos (sem cartão e sem contrato de dívida)
const spotTransactions = computed(() => {
  return allMonthTransactions.value.filter((tx) => {
    if (tx.kind === 'debt' || tx.card?.id) return false
    if (scopeFilter.value === 'shared') {
      return Boolean(tx.isShared)
    }
    const mine = isMyResource(tx.owner ?? null, authStore.currentUserId)
    const paidByMe =
      Boolean(authStore.currentUserId && tx.paidBy?.id === authStore.currentUserId)
    return mine || paidByMe
  })
})

const totalSpotAmount = computed(() =>
  spotTransactions.value.reduce((sum, tx) => sum + Number(tx.amount || 0), 0),
)

interface CategoryBreakdownRow {
  key: string
  categoryId: string | null
  name: string
  amount: number
  count: number
  percent: number
}

const categoryBreakdown = computed<CategoryBreakdownRow[]>(() => {
  const map = new Map<string, { categoryId: string | null; name: string; amount: number; count: number }>()
  for (const tx of spotTransactions.value) {
    const key = tx.category?.id || '__uncategorized__'
    const name = tx.category?.name || 'Sem categoria'
    const cur = map.get(key) ?? {
      categoryId: tx.category?.id ?? null,
      name,
      amount: 0,
      count: 0,
    }
    cur.amount += Number(tx.amount || 0)
    cur.count += 1
    map.set(key, cur)
  }

  const total = totalSpotAmount.value
  return Array.from(map.entries())
    .map(([key, val]) => ({
      key,
      categoryId: val.categoryId,
      name: val.name,
      amount: val.amount,
      count: val.count,
      percent: total > 0 ? Math.round((val.amount / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
})

const topCategory = computed(() => categoryBreakdown.value[0] ?? null)

const visibleTransactions = computed(() => {
  if (activeCategoryFilter.value === 'all') return spotTransactions.value
  return spotTransactions.value.filter((tx) => {
    const key = tx.category?.id || '__uncategorized__'
    return key === activeCategoryFilter.value
  })
})

function toggleCategoryFilter(key: string) {
  activeCategoryFilter.value = activeCategoryFilter.value === key ? 'all' : key
}

function openCreateDrawer() {
  editingTx.value = null
  formDescription.value = ''
  formAmount.value = ''
  formDate.value = defaultDateForMonth(selectedMonth.value)
  formCategoryId.value = ''
  formCategoryManual.value = false
  formIsShared.value = scopeFilter.value === 'shared' && hasPartner.value
  showNewCatInput.value = false
  newCatName.value = ''
  drawerOpen.value = true
}

function openEditDrawer(tx: Transaction) {
  editingTx.value = tx
  formDescription.value = tx.description
  formAmount.value = tx.amount
  formDate.value = (tx.paidAt || tx.occurredAt || '').slice(0, 10) || defaultDateForMonth(selectedMonth.value)
  formCategoryId.value = tx.category?.id ?? ''
  formCategoryManual.value = true
  formIsShared.value = Boolean(tx.isShared)
  showNewCatInput.value = false
  newCatName.value = ''
  drawerOpen.value = true
}

async function handleCreateQuickCategory() {
  const clean = newCatName.value.trim()
  if (!clean || creatingCat.value) return
  creatingCat.value = true
  try {
    const created = await categoriesApi.create({ name: clean, type: 'expense' })
    expenseCategories.value = sortExpenseCategoriesForPicker([
      ...expenseCategories.value,
      created,
    ])
    formCategoryId.value = created.id
    formCategoryManual.value = true
    newCatName.value = ''
    showNewCatInput.value = false
    toastStore.success(`Categoria "${created.name}" criada!`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao criar categoria.')
  } finally {
    creatingCat.value = false
  }
}

async function handleSaveForm() {
  const desc = formDescription.value.trim()
  const amount = Number(formAmount.value)
  if (!desc) {
    toastStore.error('Informe o que você comprou.')
    return
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    toastStore.error('Informe um valor válido maior que zero.')
    return
  }

  savingForm.value = true
  const chosenDate =
    formDate.value && /^\d{4}-\d{2}-\d{2}$/.test(formDate.value)
      ? formDate.value
      : defaultDateForMonth(selectedMonth.value)
  const isoDate = new Date(`${chosenDate}T12:00:00`).toISOString()

  try {
    if (editingTx.value) {
      await transactionsApi.update(editingTx.value.id, {
        description: desc,
        amount,
        occurredAt: isoDate,
        paidAt: isoDate,
        categoryId: formCategoryId.value || null,
        isShared: hasPartner.value ? formIsShared.value : false,
      })
      toastStore.success('Compra pontual atualizada!')
    } else {
      await transactionsApi.createExpense({
        description: desc,
        amount,
        occurredAt: isoDate,
        paidAt: isoDate,
        status: 'cleared',
        referenceMonth: selectedMonth.value,
        categoryId: formCategoryId.value || undefined,
        isShared: hasPartner.value ? formIsShared.value : false,
      })
      toastStore.success('Compra pontual registrada!')
    }
    drawerOpen.value = false
    await Promise.all([
      loadData(),
      dashboardStore.fetchSummary(selectedMonth.value),
    ])
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao salvar compra pontual.')
  } finally {
    savingForm.value = false
  }
}

async function handleDelete(tx: Transaction) {
  try {
    await transactionsApi.delete(tx.id)
    toastStore.success(`${tx.description} removido.`)
    await Promise.all([
      loadData(),
      dashboardStore.fetchSummary(selectedMonth.value),
    ])
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao excluir compra pontual.')
  }
}

function secondaryMeta(tx: Transaction): string {
  const parts: string[] = [formatBrShortDate(tx.paidAt || tx.occurredAt)]
  const owner = ownerBadgeLabel(tx.owner ?? null, authStore.currentUserId)
  if (owner) parts.push(`De ${owner}`)
  if (tx.isShared && tx.paidBy) {
    const payer = payerBadgeLabel(tx.paidBy)
    if (payer) parts.push(payer)
  }
  return parts.join(' · ')
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
    <!-- Cabeçalho e Seletor de Mês -->
    <header class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Gastos Pontuais
          </h1>
          <Badge variant="secondary" class="text-[11px] font-semibold">
            Destrinchado
          </Badge>
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Acompanhe para onde foram as compras avulsas do dia a dia (padaria, mercado, lazer, farmácia) por categoria.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center rounded-xl border border-border bg-card p-1">
          <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" @click="changeMonth(-1)">
            <ChevronLeft class="h-4 w-4" />
          </Button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-foreground hover:text-primary transition-colors"
            title="Voltar para o mês atual"
            @click="goCurrentMonth"
          >
            <Calendar class="h-3.5 w-3.5 text-primary" />
            <span>{{ periodLabel }}</span>
          </button>
          <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" @click="changeMonth(1)">
            <ChevronRight class="h-4 w-4" />
          </Button>
        </div>

        <Button size="sm" @click="openCreateDrawer">
          <Plus class="mr-1.5 h-4 w-4" />
          Nova compra pontual
        </Button>
      </div>
    </header>

    <!-- Chave Individual vs Casal -->
    <div v-if="hasPartner" class="flex items-center justify-between">
      <div class="inline-flex items-center rounded-xl border border-border bg-card p-1">
        <button
          type="button"
          class="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors"
          :class="
            scopeFilter === 'individual'
              ? 'bg-secondary text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="scopeFilter = 'individual'"
        >
          Meus gastos
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors"
          :class="
            scopeFilter === 'shared'
              ? 'bg-secondary text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="scopeFilter = 'shared'"
        >
          <Users class="h-3.5 w-3.5 text-primary" />
          Casal
        </button>
      </div>
    </div>

    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-28 w-full rounded-2xl" />
      <Skeleton class="h-56 w-full rounded-2xl" />
    </div>

    <!-- Estado Vazio -->
    <Card v-else-if="spotTransactions.length === 0" class="border-dashed">
      <CardContent class="flex flex-col items-center justify-center py-14 text-center">
        <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <ShoppingBag class="h-6 w-6" />
        </div>
        <p class="text-sm font-bold text-foreground">
          Nenhuma compra pontual em {{ periodLabel }}
        </p>
        <p class="mt-1 max-w-md text-xs text-muted-foreground">
          Sempre que registrar compras pagas no dia a dia (dinheiro, Pix ou débito), elas aparecem aqui separadas por categoria.
        </p>
        <Button size="sm" class="mt-4" @click="openCreateDrawer">
          <Plus class="mr-1.5 h-4 w-4" />
          Registrar primeira compra pontual
        </Button>
      </CardContent>
    </Card>

    <template v-else>
      <!-- Cards de Resumo -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card class="border-border/80">
          <CardContent class="p-4">
            <div class="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Total avulso em {{ periodLabel }}</span>
              <ShoppingBag class="h-4 w-4 text-primary" />
            </div>
            <p class="mt-2 text-2xl font-extrabold tracking-tight text-foreground tabular-nums">
              {{ formatCurrency(totalSpotAmount) }}
            </p>
            <p class="mt-1 text-[11px] text-muted-foreground">
              Já abatido do seu saldo livre do mês
            </p>
          </CardContent>
        </Card>

        <Card class="border-border/80">
          <CardContent class="p-4">
            <div class="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Quantidade de compras</span>
              <Layers class="h-4 w-4 text-primary" />
            </div>
            <p class="mt-2 text-2xl font-extrabold tracking-tight text-foreground">
              {{ spotTransactions.length }}
            </p>
            <p class="mt-1 text-[11px] text-muted-foreground">
              Distribuídas em {{ categoryBreakdown.length }}
              {{ categoryBreakdown.length === 1 ? 'categoria' : 'categorias' }}
            </p>
          </CardContent>
        </Card>

        <Card class="border-border/80">
          <CardContent class="p-4">
            <div class="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Maior categoria no mês</span>
              <PieChart class="h-4 w-4 text-primary" />
            </div>
            <p class="mt-2 truncate text-lg font-bold text-foreground">
              {{ topCategory?.name || 'Sem categoria' }}
            </p>
            <p v-if="topCategory" class="mt-1 text-[11px] text-muted-foreground">
              <strong class="tabular-nums text-foreground">{{ formatCurrency(topCategory.amount) }}</strong>
              ({{ topCategory.percent }}% dos avulsos)
            </p>
          </CardContent>
        </Card>
      </div>

      <!-- Grade Principal: Destrinchado por Categoria + Lista de Lançamentos -->
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <!-- Coluna Esquerda: Destrinchado por Categoria (clicável para filtrar) -->
        <Card class="border-border/80 lg:col-span-5 h-fit">
          <CardHeader class="flex flex-row items-center justify-between border-b border-border/70 px-4 py-3.5">
            <div class="flex items-center gap-2">
              <PieChart class="h-4 w-4 text-primary" />
              <CardTitle class="text-sm font-bold">Por Categoria</CardTitle>
            </div>
            <button
              v-if="activeCategoryFilter !== 'all'"
              type="button"
              class="text-[11px] font-semibold text-primary hover:underline"
              @click="activeCategoryFilter = 'all'"
            >
              Mostrar todas
            </button>
          </CardHeader>

          <CardContent class="space-y-2.5 p-4">
            <button
              v-for="row in categoryBreakdown"
              :key="row.key"
              type="button"
              class="w-full rounded-xl border p-3 text-left transition-all"
              :class="
                activeCategoryFilter === row.key
                  ? 'border-primary bg-primary/10 shadow-2xs'
                  : 'border-border/70 bg-background hover:border-primary/40 hover:bg-muted/30'
              "
              @click="toggleCategoryFilter(row.key)"
            >
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="font-semibold text-foreground truncate">
                  {{ row.name }}
                </span>
                <span class="shrink-0 font-bold text-foreground tabular-nums">
                  {{ formatCurrency(row.amount) }}
                </span>
              </div>

              <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full bg-primary transition-all duration-300"
                  :style="{ width: `${Math.max(row.percent, 4)}%` }"
                />
              </div>

              <div class="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>{{ row.count }} {{ row.count === 1 ? 'compra' : 'compras' }}</span>
                <span>{{ row.percent }}%</span>
              </div>
            </button>
          </CardContent>
        </Card>

        <!-- Coluna Direita: Itens Lançados -->
        <Card class="border-border/80 lg:col-span-7">
          <CardHeader class="flex flex-row items-center justify-between border-b border-border/70 px-4 py-3.5 sm:px-5">
            <div class="flex items-center gap-2">
              <CardTitle class="text-sm font-bold">
                Compras Registradas
              </CardTitle>
              <Badge variant="secondary">{{ visibleTransactions.length }}</Badge>
            </div>
            <span class="text-xs font-semibold text-muted-foreground tabular-nums">
              {{
                formatCurrency(
                  visibleTransactions.reduce((s, t) => s + Number(t.amount || 0), 0),
                )
              }}
            </span>
          </CardHeader>

          <CardContent class="divide-y divide-border p-0">
            <div
              v-for="tx in visibleTransactions"
              :key="tx.id"
              class="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:px-5"
            >
              <div class="min-w-0 flex-1">
                <TruncatedText
                  :text="tx.description"
                  class="text-sm font-semibold text-foreground"
                />

                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge
                    :variant="tx.category?.name ? 'secondary' : 'outline'"
                    class="gap-1 text-[10px] px-1.5 py-0"
                  >
                    <Tag class="h-2.5 w-2.5 text-primary" />
                    {{ tx.category?.name || 'Sem categoria' }}
                  </Badge>

                  <Badge
                    v-if="scopeFilter === 'individual' && tx.isShared"
                    variant="outline"
                    class="gap-1 text-[10px] px-1.5 py-0"
                  >
                    <Users class="h-2.5 w-2.5 text-primary" />
                    Casal
                  </Badge>

                  <span class="text-[11px] text-muted-foreground">
                    {{ secondaryMeta(tx) }}
                  </span>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <span class="mr-1 text-sm font-bold text-foreground tabular-nums">
                  {{ formatCurrency(tx.amount) }}
                </span>

                <Button
                  v-if="isMyResource(tx.owner ?? null, authStore.currentUserId) || tx.isShared"
                  variant="ghost"
                  size="icon"
                  class="h-8 w-8 text-muted-foreground hover:text-foreground"
                  title="Editar compra"
                  @click="openEditDrawer(tx)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                </Button>

                <Button
                  v-if="isMyResource(tx.owner ?? null, authStore.currentUserId)"
                  variant="ghost"
                  size="icon"
                  class="h-8 w-8 text-muted-foreground hover:text-destructive"
                  title="Excluir compra"
                  @click="handleDelete(tx)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </template>

    <!-- Gaveta: Nova ou Editar Compra Pontual -->
    <Sheet
      :open="drawerOpen"
      :title="editingTx ? 'Editar compra pontual' : 'Nova compra pontual'"
      description="Informe o item, o valor pago e a categoria para acompanhar seus gastos destrinchados."
      @update:open="drawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveForm">
        <div v-if="!editingTx" class="space-y-1.5">
          <span class="block text-[11px] font-medium text-muted-foreground">
            Sugestões rápidas:
          </span>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in QUICK_SPOT_PRESETS"
              :key="preset"
              type="button"
              class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
              :class="
                formDescription === preset
                  ? 'border-primary bg-primary/10 text-primary font-semibold'
                  : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
              "
              @click="formDescription = preset"
            >
              {{ preset }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">O que você comprou?</label>
          <input
            v-model="formDescription"
            type="text"
            maxlength="140"
            required
            placeholder="Ex.: Pão na padaria, Feira, Farmácia..."
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Valor pago</label>
            <CurrencyInput v-model="formAmount" placeholder="15,00" required />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Data</label>
            <input
              v-model="formDate"
              type="date"
              required
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <!-- Seletor de Categoria + Criar Nova Categoria -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-xs font-semibold text-foreground">Categoria</label>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              @click="showNewCatInput = !showNewCatInput"
            >
              <Sparkles class="h-3 w-3" />
              <span>{{ showNewCatInput ? 'Cancelar nova' : 'Criar categoria' }}</span>
            </button>
          </div>

          <div v-if="showNewCatInput" class="flex gap-2">
            <input
              v-model="newCatName"
              type="text"
              maxlength="50"
              placeholder="Nome da nova categoria..."
              class="flex h-9 flex-1 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              class="h-9"
              :disabled="creatingCat || !newCatName.trim()"
              @click="handleCreateQuickCategory"
            >
              Adicionar
            </Button>
          </div>

          <div v-if="quickCategoryChips.length > 0" class="flex flex-wrap gap-1.5">
            <button
              v-for="cat in quickCategoryChips"
              :key="cat.id"
              type="button"
              class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="
                formCategoryId === cat.id
                  ? 'border-primary bg-primary/15 text-primary font-semibold'
                  : 'border-border bg-muted/35 text-muted-foreground hover:text-foreground'
              "
              @click="formCategoryId = cat.id; formCategoryManual = true"
            >
              {{ cat.name }}
            </button>
          </div>

          <select
            v-model="formCategoryId"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            @change="formCategoryManual = true"
          >
            <option value="">Sem categoria / Automática</option>
            <option v-for="cat in expenseCategories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </option>
          </select>
        </div>

        <div v-if="hasPartner">
          <label
            class="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 text-xs font-medium text-foreground"
          >
            <input
              v-model="formIsShared"
              type="checkbox"
              class="h-4 w-4 rounded border-input accent-primary"
            />
            Compra compartilhada do casal
          </label>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="drawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingForm">
            {{ savingForm ? 'Salvando...' : 'Salvar compra' }}
          </Button>
        </div>
      </form>
    </Sheet>
  </div>
</template>
