<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  mealsApi,
  type MealFrequentDish,
  type MealHouseholdMember,
  type MealPlanDay,
  type MealPlanEntry,
  type MealSlot,
} from '@/api/meals.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { useToastStore } from '@/stores/toast/toast.store'
import {
  CalendarDays,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Copy,
  Cookie,
  Loader2,
  Moon,
  Pencil,
  Plus,
  ShoppingCart,
  Sparkles,
  Sun,
  Trash2,
  UtensilsCrossed,
} from 'lucide-vue-next'

const router = useRouter()
const toastStore = useToastStore()

const loading = ref(true)
const weekStart = ref('')
const weekEnd = ref('')
const prevWeekStart = ref('')
const nextWeekStart = ref('')
const currentWeekStart = ref('')
const isCurrentWeek = ref(true)
const hasPartner = ref(false)
const shoppingModuleEnabled = ref(false)
const householdMembers = ref<MealHouseholdMember[]>([])
const days = ref<MealPlanDay[]>([])
const totalMeals = ref(0)
const totalIngredientsCount = ref(0)
const frequentDishes = ref<MealFrequentDish[]>([])

const selectedDayFilter = ref<number | 'all'>('all')
const copyingPrev = ref(false)
const sendingAllShopping = ref(false)
const sendingEntryId = ref<string | null>(null)

// Add / Edit Meal Sheet
const drawerOpen = ref(false)
const editingEntry = ref<MealPlanEntry | null>(null)
const formDayOfWeek = ref(0)
const formSlot = ref<MealSlot>('dinner')
const formTitle = ref('')
const formIngredients = ref('')
const formCookUserId = ref('')
const formIsShared = ref(true)
const formNotes = ref('')
const savingForm = ref(false)

const SLOT_META: Record<MealSlot, { label: string; icon: any; badgeClass: string }> = {
  breakfast: {
    label: 'Café',
    icon: Coffee,
    badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  },
  lunch: {
    label: 'Almoço',
    icon: Sun,
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  },
  snack: {
    label: 'Lanche',
    icon: Cookie,
    badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
  },
  dinner: {
    label: 'Jantar',
    icon: Moon,
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  },
}

function formatDayMonth(iso: string): string {
  if (!iso || iso.length < 10) return iso
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

const weekRangeLabel = computed(() => {
  if (!weekStart.value || !weekEnd.value) return 'Semana atual'
  return `${formatDayMonth(weekStart.value)} a ${formatDayMonth(weekEnd.value)}`
})

const visibleDays = computed(() => {
  if (selectedDayFilter.value === 'all') return days.value
  return days.value.filter((d) => d.dayOfWeek === selectedDayFilter.value)
})

function applyResponse(res: Awaited<ReturnType<typeof mealsApi.getWeek>>) {
  weekStart.value = res.weekStart
  weekEnd.value = res.weekEnd
  prevWeekStart.value = res.prevWeekStart
  nextWeekStart.value = res.nextWeekStart
  currentWeekStart.value = res.currentWeekStart
  isCurrentWeek.value = res.isCurrentWeek
  hasPartner.value = res.hasPartner
  shoppingModuleEnabled.value = res.shoppingModuleEnabled
  householdMembers.value = res.householdMembers
  days.value = res.days
  totalMeals.value = res.totalMeals
  totalIngredientsCount.value = res.totalIngredientsCount
  frequentDishes.value = res.frequentDishes
}

async function loadWeek(targetWeekStart?: string) {
  loading.value = true
  try {
    const res = await mealsApi.getWeek(targetWeekStart)
    applyResponse(res)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao carregar cardápio da semana.')
  } finally {
    loading.value = false
  }
}

onMounted(() => loadWeek())

function openAddMeal(dayOfWeek = 0, slot: MealSlot = 'dinner') {
  editingEntry.value = null
  formDayOfWeek.value = dayOfWeek
  formSlot.value = slot
  formTitle.value = ''
  formIngredients.value = ''
  formCookUserId.value = ''
  formIsShared.value = hasPartner.value
  formNotes.value = ''
  drawerOpen.value = true
}

function openEditMeal(entry: MealPlanEntry) {
  editingEntry.value = entry
  formDayOfWeek.value = entry.dayOfWeek
  formSlot.value = entry.slot
  formTitle.value = entry.title
  formIngredients.value = entry.ingredients || ''
  formCookUserId.value = entry.cookUserId || ''
  formIsShared.value = entry.isShared
  formNotes.value = entry.notes || ''
  drawerOpen.value = true
}

function applyDishSuggestion(dish: MealFrequentDish) {
  formTitle.value = dish.title
  if (!editingEntry.value) {
    formSlot.value = dish.slot
  }
  if (dish.ingredients && !formIngredients.value.trim()) {
    formIngredients.value = dish.ingredients
  } else if (dish.ingredients) {
    formIngredients.value = dish.ingredients
  }
}

async function handleSaveMeal() {
  const title = formTitle.value.trim()
  if (!title || savingForm.value) return
  savingForm.value = true
  try {
    if (editingEntry.value) {
      const res = await mealsApi.update(editingEntry.value.id, {
        dayOfWeek: formDayOfWeek.value,
        slot: formSlot.value,
        title,
        ingredients: formIngredients.value.trim() || null,
        cookUserId: formCookUserId.value || null,
        isShared: hasPartner.value ? formIsShared.value : false,
        notes: formNotes.value.trim() || null,
      })
      applyResponse(res)
      toastStore.success('Refeição atualizada!')
    } else {
      const res = await mealsApi.create({
        weekStart: weekStart.value,
        dayOfWeek: formDayOfWeek.value,
        slot: formSlot.value,
        title,
        ingredients: formIngredients.value.trim() || null,
        cookUserId: formCookUserId.value || null,
        isShared: hasPartner.value ? formIsShared.value : false,
        notes: formNotes.value.trim() || null,
      })
      applyResponse(res)
      toastStore.success('Refeição adicionada ao cardápio!')
    }
    drawerOpen.value = false
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao salvar refeição.')
  } finally {
    savingForm.value = false
  }
}

async function handleDeleteMeal(entry: MealPlanEntry) {
  try {
    const res = await mealsApi.remove(entry.id)
    applyResponse(res)
    toastStore.success('Refeição removida do cardápio.')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao excluir refeição.')
  }
}

async function handleCopyPreviousWeek() {
  if (copyingPrev.value || !weekStart.value) return
  copyingPrev.value = true
  try {
    const res = await mealsApi.copyPreviousWeek(weekStart.value)
    applyResponse(res)
    const count = res.copiedCount ?? 0
    toastStore.success(
      count > 0
        ? `${count} ${count === 1 ? 'refeição copiada' : 'refeições copiadas'} da semana anterior!`
        : 'As refeições da semana anterior já estavam neste cardápio.',
    )
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao copiar semana anterior.')
  } finally {
    copyingPrev.value = false
  }
}

async function handleSendAllIngredients() {
  if (sendingAllShopping.value || !weekStart.value) return
  sendingAllShopping.value = true
  try {
    const res = await mealsApi.sendToShoppingList({ weekStart: weekStart.value })
    toastStore.success(
      `${res.addedCount} novos itens enviados para a Lista de Compras (${res.totalProcessed} ingredientes lidos)!`,
    )
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao enviar ingredientes para a lista.')
  } finally {
    sendingAllShopping.value = false
  }
}

async function handleSendSingleEntryIngredients(entry: MealPlanEntry) {
  if (sendingEntryId.value) return
  sendingEntryId.value = entry.id
  try {
    const res = await mealsApi.sendToShoppingList({ entryId: entry.id })
    toastStore.success(
      `Ingredientes de "${entry.title}" enviados para a Lista de Compras (${res.addedCount} novos)!`,
    )
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao enviar ingredientes.')
  } finally {
    sendingEntryId.value = null
  }
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <!-- Cabeçalho e Navegação de Semana -->
    <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Cardápio da Semana
          </h1>
          <Badge variant="secondary" class="text-[11px] font-semibold">
            Casa & Rotina
          </Badge>
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Planejem o almoço e o jantar da semana e enviem os ingredientes direto para a Lista de Compras.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Semana anterior"
            @click="loadWeek(prevWeekStart)"
          >
            <ChevronLeft class="h-4 w-4" />
          </button>
          <div class="flex items-center gap-1.5 px-2.5 text-xs font-bold text-foreground">
            <CalendarDays class="h-3.5 w-3.5 text-primary" />
            <span>{{ weekRangeLabel }}</span>
          </div>
          <button
            type="button"
            class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Próxima semana"
            @click="loadWeek(nextWeekStart)"
          >
            <ChevronRight class="h-4 w-4" />
          </button>
        </div>

        <Button
          v-if="!isCurrentWeek"
          variant="outline"
          size="sm"
          @click="loadWeek(currentWeekStart)"
        >
          Hoje
        </Button>

        <Button
          variant="outline"
          size="sm"
          :disabled="copyingPrev"
          @click="handleCopyPreviousWeek"
        >
          <Loader2 v-if="copyingPrev" class="mr-1.5 h-3.5 w-3.5 animate-spin" />
          <Copy v-else class="mr-1.5 h-3.5 w-3.5" />
          Repetir semana anterior
        </Button>

        <Button
          size="sm"
          @click="openAddMeal(days.find((d) => d.isToday)?.dayOfWeek ?? 0, 'dinner')"
        >
          <Plus class="mr-1.5 h-4 w-4" />
          Adicionar prato
        </Button>
      </div>
    </div>

    <div v-if="loading" class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      <Skeleton v-for="i in 6" :key="i" class="h-44 w-full rounded-2xl" />
    </div>

    <template v-else>
      <!-- Barra de Resumo e Integração com Lista de Compras -->
      <Card class="border-border/80">
        <CardContent class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <UtensilsCrossed class="h-5 w-5" />
            </div>
            <div>
              <p class="text-sm font-bold text-foreground">
                {{ totalMeals }} {{ totalMeals === 1 ? 'refeição planejada' : 'refeições planejadas' }} nesta semana
              </p>
              <p class="text-xs text-muted-foreground">
                {{ totalIngredientsCount }} {{ totalIngredientsCount === 1 ? 'ingrediente listado' : 'ingredientes listados' }} prontos para o mercado
              </p>
            </div>
          </div>

          <div v-if="shoppingModuleEnabled" class="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              :disabled="sendingAllShopping || totalIngredientsCount === 0"
              @click="handleSendAllIngredients"
            >
              <Loader2 v-if="sendingAllShopping" class="mr-1.5 h-3.5 w-3.5 animate-spin" />
              <ShoppingCart v-else class="mr-1.5 h-3.5 w-3.5 text-primary" />
              Enviar semana p/ Compras
            </Button>
            <Button variant="ghost" size="sm" class="text-xs" @click="router.push('/shopping')">
              Abrir Lista
            </Button>
          </div>
        </CardContent>
      </Card>

      <!-- Filtro Rápido por Dia (muito útil no celular) -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          class="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            selectedDayFilter === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          "
          @click="selectedDayFilter = 'all'"
        >
          Semana toda
        </button>
        <button
          v-for="day in days"
          :key="day.dayOfWeek"
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors"
          :class="
            selectedDayFilter === day.dayOfWeek
              ? 'bg-primary text-primary-foreground'
              : day.isToday
                ? 'border border-primary/50 bg-primary/10 text-foreground'
                : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          "
          @click="selectedDayFilter = day.dayOfWeek"
        >
          <span>{{ day.shortLabel }}</span>
          <span class="text-[10px] opacity-75">{{ day.dayMonth }}</span>
        </button>
      </div>

      <!-- Grade dos Dias da Semana -->
      <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        <Card
          v-for="day in visibleDays"
          :key="day.dayOfWeek"
          class="flex flex-col border-border/80 transition-colors"
          :class="{ 'ring-1 ring-primary/50 border-primary/40': day.isToday }"
        >
          <CardHeader class="flex flex-row items-center justify-between space-y-0 border-b border-border/60 px-4 py-3">
            <div class="flex items-center gap-2">
              <CardTitle class="text-sm font-bold text-foreground">
                {{ day.fullLabel }}
              </CardTitle>
              <span class="text-xs text-muted-foreground">{{ day.dayMonth }}</span>
              <Badge v-if="day.isToday" variant="default" class="px-1.5 py-0 text-[10px]">
                Hoje
              </Badge>
            </div>

            <div class="flex items-center gap-1">
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                @click="openAddMeal(day.dayOfWeek, 'lunch')"
              >
                <Plus class="h-3 w-3 text-primary" />
                Almoço
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                @click="openAddMeal(day.dayOfWeek, 'dinner')"
              >
                <Plus class="h-3 w-3 text-primary" />
                Jantar
              </button>
            </div>
          </CardHeader>

          <CardContent class="flex-1 p-3">
            <div
              v-if="day.entries.length === 0"
              class="flex h-24 flex-col items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/15 px-3 text-center"
            >
              <p class="text-xs text-muted-foreground">Sem refeições definidas</p>
              <button
                type="button"
                class="mt-1 text-[11px] font-semibold text-primary hover:underline"
                @click="openAddMeal(day.dayOfWeek, 'dinner')"
              >
                Planejar prato para {{ day.fullLabel.toLowerCase() }}
              </button>
            </div>

            <div v-else class="space-y-2">
              <div
                v-for="entry in day.entries"
                :key="entry.id"
                class="rounded-xl border border-border/70 bg-muted/20 p-2.5 transition-colors hover:bg-muted/35"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                        :class="SLOT_META[entry.slot].badgeClass"
                      >
                        <component :is="SLOT_META[entry.slot].icon" class="h-2.5 w-2.5" />
                        {{ SLOT_META[entry.slot].label }}
                      </span>

                      <Badge v-if="entry.cookUserName" variant="outline" class="gap-1 text-[10px]">
                        <ChefHat class="h-2.5 w-2.5 text-primary" />
                        {{ entry.cookUserName }}
                      </Badge>
                    </div>

                    <TruncatedText
                      :text="entry.title"
                      class="mt-1 text-sm font-semibold text-foreground"
                    />

                    <p
                      v-if="entry.ingredients"
                      class="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground"
                    >
                      {{ entry.ingredients }}
                    </p>
                  </div>

                  <div class="flex shrink-0 items-center gap-0.5">
                    <button
                      v-if="shoppingModuleEnabled && entry.ingredientsCount > 0"
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary"
                      title="Enviar ingredientes desta refeição para a Lista de Compras"
                      :disabled="sendingEntryId === entry.id"
                      @click="handleSendSingleEntryIngredients(entry)"
                    >
                      <Loader2 v-if="sendingEntryId === entry.id" class="h-3.5 w-3.5 animate-spin" />
                      <ShoppingCart v-else class="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title="Editar refeição"
                      @click="openEditMeal(entry)"
                    >
                      <Pencil class="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                      title="Remover refeição"
                      @click="handleDeleteMeal(entry)"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </template>

    <!-- Gaveta Inferior: Adicionar ou Editar Prato -->
    <Sheet
      :open="drawerOpen"
      :title="editingEntry ? 'Editar refeição do cardápio' : 'Adicionar refeição ao cardápio'"
      description="Escolha o dia, o período e liste os ingredientes para enviar ao mercado quando quiser."
      @update:open="drawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveMeal">
        <!-- Sugestões Rápidas de Pratos -->
        <div v-if="frequentDishes.length > 0" class="space-y-1.5">
          <p class="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
            <Sparkles class="h-3 w-3 text-primary" />
            Ideias e pratos frequentes (toque para preencher):
          </p>
          <div class="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
            <button
              v-for="dish in frequentDishes"
              :key="dish.title"
              type="button"
              class="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10"
              @click="applyDishSuggestion(dish)"
            >
              {{ dish.title }}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Dia da semana</label>
            <select
              v-model.number="formDayOfWeek"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option v-for="d in days" :key="d.dayOfWeek" :value="d.dayOfWeek">
                {{ d.fullLabel }} ({{ d.dayMonth }})
              </option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Refeição</label>
            <select
              v-model="formSlot"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="breakfast">Café da manhã</option>
              <option value="lunch">Almoço</option>
              <option value="snack">Lanche da tarde</option>
              <option value="dinner">Jantar</option>
            </select>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">Prato / Refeição</label>
          <input
            v-model="formTitle"
            type="text"
            maxlength="140"
            required
            placeholder="Ex.: Strogonoff de frango com arroz"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Ingredientes para a Lista de Compras (opcional)
          </label>
          <textarea
            v-model="formIngredients"
            rows="3"
            maxlength="600"
            placeholder="Separe por vírgula. Ex.: 600g peito de frango, 1 cx creme de leite, batata palha"
            class="w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div v-if="hasPartner" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Quem cozinha (opcional)</label>
            <select
              v-model="formCookUserId"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Sem definição / Juntos</option>
              <option v-for="m in householdMembers" :key="m.id" :value="m.id">
                {{ m.name }}{{ m.isMe ? ' (você)' : '' }}
              </option>
            </select>
          </div>

          <div class="flex items-end">
            <label
              class="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 text-xs font-medium text-foreground"
            >
              <input
                v-model="formIsShared"
                type="checkbox"
                class="h-4 w-4 rounded border-input accent-primary"
              />
              Compartilhar no cardápio do casal
            </label>
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="drawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingForm">
            {{ savingForm ? 'Salvando...' : 'Salvar no cardápio' }}
          </Button>
        </div>
      </form>
    </Sheet>
  </div>
</template>
