<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  shoppingApi,
  type ShoppingCategory,
  type ShoppingFrequentSuggestion,
  type ShoppingItem,
} from '@/api/shopping.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useToastStore } from '@/stores/toast/toast.store'
import { formatCurrency } from '@/utils/month'
import { personShortName } from '@/utils/owner'
import {
  Apple,
  Beef,
  Check,
  CheckCircle2,
  Coffee,
  GlassWater,
  Home,
  Loader2,
  Milk,
  Package,
  Pencil,
  Pill,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  SprayCan,
  Trash2,
  Undo2,
  Users,
} from 'lucide-vue-next'

const authStore = useAuthStore()
const toastStore = useToastStore()

const loading = ref(true)
const refreshing = ref(false)
const items = ref<ShoppingItem[]>([])
const frequentSuggestions = ref<ShoppingFrequentSuggestion[]>([])

const hasPartner = computed(() => Boolean(authStore.profile?.partner))
const scopeFilter = ref<'shared' | 'individual'>('shared')

// Quick Add
const quickInput = ref('')
const quickCategory = ref<'auto' | ShoppingCategory>('auto')
const addingQuick = ref(false)
const togglingIds = ref<Set<string>>(new Set())

// Edit Item Drawer
const editOpen = ref(false)
const editingItem = ref<ShoppingItem | null>(null)
const editName = ref('')
const editCategory = ref<ShoppingCategory>('mercearia')
const editQuantity = ref('')
const editEstimatedPrice = ref<number | ''>('')
const editNotes = ref('')
const savingEdit = ref(false)

// Checkout / Finalizar Compra Drawer
const checkoutOpen = ref(false)
const checkoutRecordExpense = ref(true)
const checkoutAmount = ref<number | ''>('')
const checkoutDescription = ref('')
const processingCheckout = ref(false)

const AISLE_META: Array<{
  value: ShoppingCategory
  label: string
  icon: any
}> = [
  { value: 'hortifruti', label: 'Hortifruti', icon: Apple },
  { value: 'carnes', label: 'Carnes & Frios', icon: Beef },
  { value: 'laticinios', label: 'Laticínios & Padaria', icon: Milk },
  { value: 'mercearia', label: 'Mercearia & Grãos', icon: Coffee },
  { value: 'bebidas', label: 'Bebidas', icon: GlassWater },
  { value: 'limpeza', label: 'Limpeza', icon: SprayCan },
  { value: 'higiene', label: 'Higiene & Farmácia', icon: Pill },
  { value: 'casa', label: 'Casa & Pets', icon: Home },
  { value: 'outros', label: 'Outros', icon: Package },
]

function getAisleMeta(cat: ShoppingCategory) {
  return AISLE_META.find((a) => a.value === cat) || AISLE_META[AISLE_META.length - 1]
}

const effectiveScope = computed<'shared' | 'individual'>(() => {
  if (!hasPartner.value) return 'individual'
  return scopeFilter.value
})

const scopedItems = computed(() => {
  if (!hasPartner.value) return items.value
  if (effectiveScope.value === 'shared') {
    return items.value.filter((i) => i.isShared)
  }
  return items.value.filter((i) => i.isMine && !i.isShared)
})

const pendingItems = computed(() => scopedItems.value.filter((i) => !i.checked))
const checkedItems = computed(() => scopedItems.value.filter((i) => i.checked))

const groupedPendingAisles = computed(() => {
  const map = new Map<ShoppingCategory, ShoppingItem[]>()
  for (const item of pendingItems.value) {
    const list = map.get(item.category) ?? []
    list.push(item)
    map.set(item.category, list)
  }

  return AISLE_META.filter((aisle) => (map.get(aisle.value)?.length ?? 0) > 0).map((aisle) => ({
    ...aisle,
    items: map.get(aisle.value) || [],
  }))
})

const estimatedCartTotal = computed(() =>
  checkedItems.value.reduce((sum, i) => sum + Number(i.estimatedPrice || 0), 0),
)

const estimatedPendingTotal = computed(() =>
  pendingItems.value.reduce((sum, i) => sum + Number(i.estimatedPrice || 0), 0),
)

async function fetchList(isManualRefresh = false) {
  if (isManualRefresh) refreshing.value = true
  else loading.value = true
  try {
    const res = await shoppingApi.getAll()
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Não foi possível carregar a lista de compras.',
    )
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function handleQuickAdd() {
  const text = quickInput.value.trim()
  if (!text || addingQuick.value) return

  addingQuick.value = true
  try {
    const res = await shoppingApi.create({
      name: text,
      ...(quickCategory.value !== 'auto' ? { category: quickCategory.value } : {}),
      isShared: effectiveScope.value === 'shared' && hasPartner.value,
    })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
    quickInput.value = ''
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao adicionar item.')
  } finally {
    addingQuick.value = false
  }
}

async function handleAddSuggestion(sug: ShoppingFrequentSuggestion) {
  if (addingQuick.value) return
  addingQuick.value = true
  try {
    const res = await shoppingApi.create({
      name: sug.name,
      category: sug.category,
      quantity: sug.defaultQuantity,
      isShared: effectiveScope.value === 'shared' && hasPartner.value,
    })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao adicionar sugestão.')
  } finally {
    addingQuick.value = false
  }
}

async function handleToggleCheck(item: ShoppingItem) {
  if (togglingIds.value.has(item.id)) return
  togglingIds.value.add(item.id)

  const prev = item.checked
  item.checked = !prev

  try {
    const res = await shoppingApi.update(item.id, { checked: !prev })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
  } catch (err) {
    item.checked = prev
    toastStore.error(err instanceof Error ? err.message : 'Erro ao atualizar item.')
  } finally {
    togglingIds.value.delete(item.id)
  }
}

function openEdit(item: ShoppingItem) {
  editingItem.value = item
  editName.value = item.name
  editCategory.value = item.category
  editQuantity.value = item.quantity || ''
  editEstimatedPrice.value = item.estimatedPrice ?? ''
  editNotes.value = item.notes || ''
  editOpen.value = true
}

async function handleSaveEdit() {
  if (!editingItem.value || savingEdit.value) return
  const cleanName = editName.value.trim()
  if (!cleanName) {
    toastStore.error('Informe o nome do item.')
    return
  }

  savingEdit.value = true
  try {
    const res = await shoppingApi.update(editingItem.value.id, {
      name: cleanName,
      category: editCategory.value,
      quantity: editQuantity.value.trim() || null,
      estimatedPrice: editEstimatedPrice.value === '' ? null : Number(editEstimatedPrice.value),
      notes: editNotes.value.trim() || null,
    })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
    editOpen.value = false
    toastStore.success('Item atualizado!')
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao salvar alterações.')
  } finally {
    savingEdit.value = false
  }
}

async function handleDeleteItem(item: ShoppingItem) {
  if (togglingIds.value.has(item.id)) return
  togglingIds.value.add(item.id)
  try {
    const res = await shoppingApi.remove(item.id)
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao remover item.')
  } finally {
    togglingIds.value.delete(item.id)
  }
}

async function handleClearCheckedOnly() {
  if (processingCheckout.value || checkedItems.value.length === 0) return
  processingCheckout.value = true
  try {
    const res = await shoppingApi.checkout({
      scope: effectiveScope.value,
      recordExpense: false,
    })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
    toastStore.success('Itens comprados limpos da lista!')
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao limpar itens.')
  } finally {
    processingCheckout.value = false
  }
}

function openCheckoutWithExpense() {
  checkoutRecordExpense.value = true
  checkoutAmount.value = estimatedCartTotal.value > 0 ? estimatedCartTotal.value : ''
  checkoutDescription.value = `Compra de mercado (${checkedItems.value.length} itens)`
  checkoutOpen.value = true
}

async function handleConfirmCheckout() {
  if (processingCheckout.value) return
  const numAmount = Number(checkoutAmount.value)
  if (checkoutRecordExpense.value && (!Number.isFinite(numAmount) || numAmount <= 0)) {
    toastStore.error('Informe o valor total pago no caixa.')
    return
  }

  processingCheckout.value = true
  try {
    const res = await shoppingApi.checkout({
      scope: effectiveScope.value,
      recordExpense: checkoutRecordExpense.value,
      totalAmount: checkoutRecordExpense.value ? numAmount : undefined,
      description: checkoutDescription.value.trim() || undefined,
    })
    items.value = res.items
    frequentSuggestions.value = res.frequentSuggestions
    checkoutOpen.value = false
    toastStore.success(
      checkoutRecordExpense.value
        ? `Compra finalizada e ${formatCurrency(numAmount)} registrado no financeiro!`
        : 'Itens comprados limpos da lista!',
    )
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao finalizar compra.')
  } finally {
    processingCheckout.value = false
  }
}

onMounted(() => {
  if (!hasPartner.value) {
    scopeFilter.value = 'individual'
  }
  fetchList()
})
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5 px-3.5 py-5 sm:px-6">
    <!-- Cabeçalho + Escopo Casal / Individual -->
    <header class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div class="space-y-0.5">
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground">
            Lista de Compras
          </h1>
          <Badge variant="secondary" class="text-[11px]">
            {{ pendingItems.length }} falta{{ pendingItems.length === 1 ? '' : 'm' }}
          </Badge>
        </div>
        <p class="text-xs text-muted-foreground">
          Digite e aperte Enter: os itens já caem organizados pelo corredor do mercado.
        </p>
      </div>

      <div class="flex items-center gap-2 self-start sm:self-auto">
        <div
          v-if="hasPartner"
          class="inline-flex items-center rounded-xl border border-border bg-card p-1 shadow-2xs"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
            :class="
              scopeFilter === 'shared'
                ? 'bg-secondary text-foreground font-semibold shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="scopeFilter = 'shared'"
          >
            <Users class="h-3.5 w-3.5 text-primary" />
            <span>Lista da Casa</span>
          </button>

          <button
            type="button"
            class="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
            :class="
              scopeFilter === 'individual'
                ? 'bg-secondary text-foreground font-semibold shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="scopeFilter = 'individual'"
          >
            Individual
          </button>
        </div>

        <Button
          variant="outline"
          size="icon"
          class="h-9 w-9 shrink-0"
          title="Sincronizar lista"
          :disabled="refreshing"
          @click="fetchList(true)"
        >
          <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': refreshing }" />
        </Button>
      </div>
    </header>

    <!-- Barra de Adição Rápida + Sugestões Frequentes -->
    <Card class="border-primary/25 shadow-sm">
      <CardContent class="space-y-3 p-3.5 sm:p-4">
        <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="handleQuickAdd">
          <div class="relative flex-1">
            <input
              v-model="quickInput"
              type="text"
              maxlength="120"
              placeholder="Ex.: Leite 6 un, Peito de frango 1kg, Detergente..."
              class="flex h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="flex items-center gap-2">
            <select
              v-model="quickCategory"
              class="h-10 flex-1 sm:w-44 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              title="Setor do mercado"
            >
              <option value="auto">Setor automático</option>
              <option v-for="aisle in AISLE_META" :key="aisle.value" :value="aisle.value">
                {{ aisle.label }}
              </option>
            </select>

            <Button type="submit" class="h-10 gap-1.5 px-4 shrink-0" :disabled="addingQuick || !quickInput.trim()">
              <Loader2 v-if="addingQuick" class="h-4 w-4 animate-spin" />
              <Plus v-else class="h-4 w-4" />
              <span>Adicionar</span>
            </Button>
          </div>
        </form>

        <!-- Sugestões em 1 toque (Itens frequentes da casa) -->
        <div v-if="frequentSuggestions.length > 0" class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span class="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground mr-1">
            <Sparkles class="h-3 w-3 text-primary" />
            <span>1 toque:</span>
          </span>

          <button
            v-for="sug in frequentSuggestions.slice(0, 8)"
            :key="sug.name"
            type="button"
            class="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/45 hover:bg-primary/10 disabled:opacity-50"
            :disabled="addingQuick"
            @click="handleAddSuggestion(sug)"
          >
            <Plus class="h-3 w-3 text-primary" />
            <span>{{ sug.name }}</span>
            <span v-if="sug.defaultQuantity" class="text-[10px] text-muted-foreground">
              ({{ sug.defaultQuantity }})
            </span>
          </button>
        </div>
      </CardContent>
    </Card>

    <!-- Loading Skeleton -->
    <div v-if="loading" class="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div class="space-y-3 lg:col-span-8">
        <Skeleton v-for="n in 3" :key="n" class="h-28 w-full rounded-xl" />
      </div>
      <div class="lg:col-span-4">
        <Skeleton class="h-48 w-full rounded-xl" />
      </div>
    </div>

    <!-- Conteúdo Principal: 2 Colunas na Web (Setores Pendentes | No Carrinho) -->
    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
      <!-- ESQUERDA: FALTA PEGAR POR SETOR DO MERCADO -->
      <div class="space-y-4 lg:col-span-7 xl:col-span-8">
        <Card v-if="groupedPendingAisles.length === 0" class="border-dashed">
          <CardContent class="flex flex-col items-center justify-center py-12 text-center">
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ShoppingCart class="h-5 w-5" />
            </div>
            <h2 class="text-sm font-semibold text-foreground">
              Sua lista está em dia!
            </h2>
            <p class="mt-1 max-w-sm text-xs text-muted-foreground">
              Digite os itens lá em cima ou toque nas sugestões rápidas para montar a próxima ida ao mercado.
            </p>
          </CardContent>
        </Card>

        <Card
          v-for="aisle in groupedPendingAisles"
          :key="aisle.value"
        >
          <CardHeader class="flex flex-row items-center justify-between border-b border-border px-4 py-2.5 sm:px-5">
            <div class="flex items-center gap-2">
              <div class="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15 text-primary">
                <component :is="aisle.icon" class="h-3.5 w-3.5" />
              </div>
              <CardTitle class="text-xs font-bold uppercase tracking-wider text-foreground">
                {{ aisle.label }}
              </CardTitle>
            </div>
            <Badge variant="secondary" class="text-[10px] px-1.5 py-0">
              {{ aisle.items.length }}
            </Badge>
          </CardHeader>

          <CardContent class="p-0">
            <ul class="divide-y divide-border" role="list">
              <li
                v-for="item in aisle.items"
                :key="item.id"
                class="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/35 sm:px-5 transition-colors"
              >
                <div class="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
                  <button
                    type="button"
                    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 bg-background transition-colors hover:border-primary hover:bg-primary/10"
                    title="Colocar no carrinho"
                    :disabled="togglingIds.has(item.id)"
                    @click="handleToggleCheck(item)"
                  >
                    <Check class="h-3.5 w-3.5 text-transparent hover:text-primary" />
                  </button>

                  <div class="min-w-0 flex-1 overflow-hidden">
                    <div class="flex items-center gap-2">
                      <TruncatedText
                        :text="item.name"
                        class="text-sm font-medium text-foreground"
                      />
                      <Badge
                        v-if="item.quantity"
                        variant="outline"
                        class="text-[10px] px-1.5 py-0 font-semibold shrink-0"
                      >
                        {{ item.quantity }}
                      </Badge>
                    </div>

                    <div
                      v-if="item.notes || (hasPartner && item.owner && !item.isMine)"
                      class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
                    >
                      <span v-if="hasPartner && item.owner && !item.isMine">
                        Adicionado por {{ personShortName(item.owner) }}
                      </span>
                      <span v-if="item.notes && hasPartner && item.owner && !item.isMine">·</span>
                      <span v-if="item.notes" class="truncate">{{ item.notes }}</span>
                    </div>
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <span
                    v-if="item.estimatedPrice"
                    class="mr-1 text-xs font-semibold tabular-nums text-muted-foreground"
                  >
                    {{ formatCurrency(item.estimatedPrice) }}
                  </span>

                  <button
                    type="button"
                    class="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    title="Editar quantidade, setor ou observação"
                    @click="openEdit(item)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    class="rounded-md p-1.5 text-muted-foreground hover:bg-red-500/10 hover:text-red-500 transition-colors"
                    title="Remover da lista"
                    @click="handleDeleteItem(item)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <!-- DIREITA: NO CARRINHO & FECHAMENTO DA COMPRA -->
      <Card class="lg:col-span-5 xl:col-span-4">
        <CardHeader class="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
          <div class="flex items-center gap-2">
            <ShoppingCart class="h-4 w-4 text-primary" />
            <CardTitle class="text-sm font-semibold">No Carrinho</CardTitle>
            <Badge :variant="checkedItems.length > 0 ? 'success' : 'secondary'">
              {{ checkedItems.length }}
            </Badge>
          </div>

          <span
            v-if="estimatedCartTotal > 0 || estimatedPendingTotal > 0"
            class="text-xs font-semibold tabular-nums text-primary"
          >
            {{ formatCurrency(estimatedCartTotal) }}
          </span>
        </CardHeader>

        <CardContent class="p-0">
          <div
            v-if="checkedItems.length === 0"
            class="flex flex-col items-center justify-center px-5 py-10 text-center"
          >
            <CheckCircle2 class="mb-2 h-7 w-7 text-muted-foreground/40" />
            <p class="text-xs font-medium text-muted-foreground">
              Conforme for colocando itens no carrinho, toque no círculo ao lado deles.
            </p>
          </div>

          <template v-else>
            <ul class="max-h-80 divide-y divide-border overflow-y-auto" role="list">
              <li
                v-for="item in checkedItems"
                :key="item.id"
                class="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  title="Devolver para a lista pendente"
                  @click="handleToggleCheck(item)"
                >
                  <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check class="h-3 w-3" />
                  </span>
                  <span class="truncate text-xs text-muted-foreground line-through">
                    {{ item.name }}
                    <template v-if="item.quantity"> ({{ item.quantity }})</template>
                  </span>
                </button>

                <div class="flex items-center gap-1 shrink-0">
                  <span
                    v-if="item.estimatedPrice"
                    class="text-xs tabular-nums text-muted-foreground"
                  >
                    {{ formatCurrency(item.estimatedPrice) }}
                  </span>
                  <button
                    type="button"
                    class="rounded p-1 text-muted-foreground hover:text-foreground"
                    title="Voltar para pendente"
                    @click="handleToggleCheck(item)"
                  >
                    <Undo2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            </ul>

            <div class="space-y-2 border-t border-border bg-muted/20 p-4">
              <Button
                class="w-full gap-1.5"
                size="sm"
                :disabled="processingCheckout"
                @click="openCheckoutWithExpense"
              >
                <Receipt class="h-4 w-4" />
                <span>Finalizar compra e lançar gasto</span>
              </Button>

              <Button
                variant="outline"
                size="xs"
                class="w-full"
                :disabled="processingCheckout"
                @click="handleClearCheckedOnly"
              >
                Apenas limpar itens comprados
              </Button>
            </div>
          </template>
        </CardContent>
      </Card>
    </div>

    <!-- Gaveta Inferior: Editar Detalhes do Item -->
    <Sheet
      :open="editOpen"
      :title="editingItem ? `Editar ${editingItem.name}` : 'Editar item'"
      description="Ajuste o setor, quantidade, observação de marca ou valor estimado."
      @update:open="editOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveEdit">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">Nome do item</label>
          <input
            v-model="editName"
            type="text"
            required
            maxlength="120"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Setor do mercado</label>
            <select
              v-model="editCategory"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option v-for="aisle in AISLE_META" :key="aisle.value" :value="aisle.value">
                {{ aisle.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Quantidade</label>
            <input
              v-model="editQuantity"
              type="text"
              maxlength="32"
              placeholder="Ex.: 2 un, 1 kg, 3 cx"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Valor estimado (opcional)</label>
            <CurrencyInput v-model="editEstimatedPrice" placeholder="0,00" />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Observação / Marca</label>
            <input
              v-model="editNotes"
              type="text"
              maxlength="240"
              placeholder="Ex.: Sem lactose, marca preferida..."
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="editOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingEdit">
            {{ savingEdit ? 'Salvando...' : 'Salvar item' }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- Gaveta Inferior: Finalizar no Caixa e Registrar no Financeiro -->
    <Sheet
      :open="checkoutOpen"
      title="Finalizar compra no mercado"
      description="Limpa os itens marcados no carrinho e já registra a despesa paga no mês atual."
      @update:open="checkoutOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleConfirmCheckout">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Valor total pago no caixa
          </label>
          <CurrencyInput v-model="checkoutAmount" placeholder="0,00" required />
          <p class="text-[11px] text-muted-foreground">
            Será registrado como gasto já quitado em {{ effectiveScope === 'shared' ? 'Casal' : 'Individual' }}. Se você pagou no cartão de crédito e prefere importar na fatura depois, clique em "Apenas limpar itens".
          </p>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Identificação do lançamento
          </label>
          <input
            v-model="checkoutDescription"
            type="text"
            maxlength="100"
            placeholder="Compra de mercado"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="checkoutOpen = false">
            Cancelar
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            :disabled="processingCheckout"
            @click="checkoutOpen = false; handleClearCheckedOnly()"
          >
            Apenas limpar itens
          </Button>
          <Button type="submit" size="sm" :disabled="processingCheckout">
            {{ processingCheckout ? 'Finalizando...' : 'Confirmar e lançar gasto' }}
          </Button>
        </div>
      </form>
    </Sheet>
  </div>
</template>
