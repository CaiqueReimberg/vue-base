<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  choresApi,
  type ChoreCategory,
  type ChoreFrequency,
  type ChoreItem,
  type ChoreMemberBalance,
  type HouseholdMemberOption,
} from '@/api/chores.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { useToastStore } from '@/stores/toast/toast.store'
import {
  Bath,
  BedDouble,
  CalendarClock,
  Check,
  CheckCircle2,
  CookingPot,
  Home,
  Loader2,
  PawPrint,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Shirt,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-vue-next'

const toastStore = useToastStore()

const loading = ref(true)
const refreshing = ref(false)
const hasPartner = ref(false)
const todayDate = ref('')
const householdMembers = ref<HouseholdMemberOption[]>([])
const items = ref<ChoreItem[]>([])
const memberBalances = ref<ChoreMemberBalance[]>([])
const totalMonthCompleted = ref(0)
const starterSuggestions = ref<
  Array<{ title: string; category: ChoreCategory; frequency: ChoreFrequency }>
>([])

const scopeFilter = ref<'shared' | 'individual'>('shared')
const viewTab = ref<'focus' | 'upcoming' | 'all' | 'done'>('focus')

// Quick Add
const quickTitle = ref('')
const quickFrequency = ref<ChoreFrequency>('weekly')
const addingQuick = ref(false)
const completingIds = ref<Set<string>>(new Set())

// Create / Edit Sheet
const drawerOpen = ref(false)
const editingChore = ref<ChoreItem | null>(null)
const formTitle = ref('')
const formCategory = ref<ChoreCategory>('geral')
const formFrequency = ref<ChoreFrequency>('weekly')
const formNextDueDate = ref('')
const formAssignedUserId = ref<string>('')
const formAutoRotate = ref(false)
const formNotes = ref('')
const savingForm = ref(false)

const CATEGORY_META: Array<{ value: ChoreCategory; label: string; icon: any }> = [
  { value: 'cozinha', label: 'Cozinha', icon: CookingPot },
  { value: 'banheiro', label: 'Banheiro', icon: Bath },
  { value: 'quartos_sala', label: 'Quartos & Sala', icon: BedDouble },
  { value: 'lavanderia', label: 'Lavanderia', icon: Shirt },
  { value: 'externo_pets', label: 'Externo & Pets', icon: PawPrint },
  { value: 'geral', label: 'Casa Geral', icon: Home },
]

const FREQUENCY_LABELS: Record<ChoreFrequency, string> = {
  once: 'Única',
  daily: 'Diária',
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
}

function getCategoryMeta(cat: ChoreCategory) {
  return CATEGORY_META.find((c) => c.value === cat) || CATEGORY_META[CATEGORY_META.length - 1]
}

function formatShortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

function formatDueLabel(item: ChoreItem): string {
  if (item.completed) return 'Concluída'
  if (item.daysUntilDue < -1) return `Atrasada há ${Math.abs(item.daysUntilDue)} dias`
  if (item.daysUntilDue === -1) return 'Atrasada desde ontem'
  if (item.daysUntilDue === 0) return 'Para hoje'
  if (item.daysUntilDue === 1) return 'Amanhã'
  if (item.daysUntilDue <= 6) return `Em ${item.daysUntilDue} dias`
  return `Dia ${formatShortDate(item.nextDueDate)}`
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
  return items.value.filter((i) => i.isOwn && !i.isShared)
})

const focusItems = computed(() =>
  scopedItems.value.filter((i) => !i.completed && i.daysUntilDue <= 0),
)

const upcomingItems = computed(() =>
  scopedItems.value.filter((i) => !i.completed && i.daysUntilDue > 0),
)

const activeItems = computed(() => scopedItems.value.filter((i) => !i.completed))
const completedItems = computed(() => scopedItems.value.filter((i) => i.completed))

const visibleItems = computed(() => {
  if (viewTab.value === 'focus') {
    return focusItems.value.length > 0 ? focusItems.value : activeItems.value
  }
  if (viewTab.value === 'upcoming') return upcomingItems.value
  if (viewTab.value === 'done') return completedItems.value
  return activeItems.value
})

function applyResponse(res: Awaited<ReturnType<typeof choresApi.getAll>>) {
  todayDate.value = res.todayDate
  hasPartner.value = res.hasPartner
  householdMembers.value = res.householdMembers
  items.value = res.items
  memberBalances.value = res.coupleBalance.members
  totalMonthCompleted.value = res.coupleBalance.totalCompleted
  starterSuggestions.value = res.starterSuggestions
}

async function load(silent = false) {
  if (silent) refreshing.value = true
  else loading.value = true
  try {
    const res = await choresApi.getAll()
    applyResponse(res)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao carregar afazeres da casa.')
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

onMounted(() => load())

async function handleQuickAdd() {
  const title = quickTitle.value.trim()
  if (!title || addingQuick.value) return
  addingQuick.value = true
  try {
    const res = await choresApi.create({
      title,
      frequency: quickFrequency.value,
      nextDueDate: todayDate.value || undefined,
      isShared: effectiveScope.value === 'shared' && hasPartner.value,
      autoRotate: effectiveScope.value === 'shared' && hasPartner.value && quickFrequency.value !== 'once',
    })
    applyResponse(res)
    quickTitle.value = ''
    toastStore.success('Tarefa adicionada à rotina!')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao criar tarefa.')
  } finally {
    addingQuick.value = false
  }
}

async function handleAddStarter(starter: {
  title: string
  category: ChoreCategory
  frequency: ChoreFrequency
}) {
  if (addingQuick.value) return
  addingQuick.value = true
  try {
    const res = await choresApi.create({
      title: starter.title,
      category: starter.category,
      frequency: starter.frequency,
      nextDueDate: todayDate.value || undefined,
      isShared: effectiveScope.value === 'shared' && hasPartner.value,
      autoRotate: effectiveScope.value === 'shared' && hasPartner.value && starter.frequency !== 'once',
    })
    applyResponse(res)
    toastStore.success(`${starter.title} adicionada!`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao adicionar sugestão.')
  } finally {
    addingQuick.value = false
  }
}

async function handleComplete(item: ChoreItem) {
  if (completingIds.value.has(item.id)) return
  const nextSet = new Set(completingIds.value)
  nextSet.add(item.id)
  completingIds.value = nextSet
  try {
    const res = await choresApi.complete(item.id)
    applyResponse(res)
    const updated = res.items.find((i) => i.id === item.id)
    if (item.frequency === 'once') {
      toastStore.success(`"${item.title}" concluída!`)
    } else if (updated) {
      const nextMsg = updated.assignedUserName
        ? `Próxima vez: ${updated.assignedUserName} em ${formatShortDate(updated.nextDueDate)}.`
        : `Próximo ciclo em ${formatShortDate(updated.nextDueDate)}.`
      toastStore.success(`Feito! ${nextMsg}`)
    }
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao concluir tarefa.')
  } finally {
    const afterSet = new Set(completingIds.value)
    afterSet.delete(item.id)
    completingIds.value = afterSet
  }
}

async function handleReopen(item: ChoreItem) {
  try {
    const res = await choresApi.update(item.id, { completed: false, nextDueDate: todayDate.value })
    applyResponse(res)
    toastStore.success('Tarefa reaberta para hoje.')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao reabrir tarefa.')
  }
}

async function handleDelete(item: ChoreItem) {
  try {
    const res = await choresApi.remove(item.id)
    applyResponse(res)
    toastStore.success('Tarefa removida.')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao remover tarefa.')
  }
}

function openCreateDrawer() {
  editingChore.value = null
  formTitle.value = ''
  formCategory.value = 'geral'
  formFrequency.value = 'weekly'
  formNextDueDate.value = todayDate.value || new Date().toISOString().slice(0, 10)
  formAssignedUserId.value = ''
  formAutoRotate.value = hasPartner.value && effectiveScope.value === 'shared'
  formNotes.value = ''
  drawerOpen.value = true
}

function openEditDrawer(item: ChoreItem) {
  editingChore.value = item
  formTitle.value = item.title
  formCategory.value = item.category
  formFrequency.value = item.frequency
  formNextDueDate.value = item.nextDueDate
  formAssignedUserId.value = item.assignedUserId || ''
  formAutoRotate.value = item.autoRotate
  formNotes.value = item.notes || ''
  drawerOpen.value = true
}

async function handleSaveForm() {
  const title = formTitle.value.trim()
  if (!title || savingForm.value) return
  savingForm.value = true
  try {
    if (editingChore.value) {
      const res = await choresApi.update(editingChore.value.id, {
        title,
        category: formCategory.value,
        frequency: formFrequency.value,
        nextDueDate: formNextDueDate.value,
        assignedUserId: formAssignedUserId.value || null,
        autoRotate: formFrequency.value !== 'once' ? formAutoRotate.value : false,
        notes: formNotes.value.trim() || null,
      })
      applyResponse(res)
      toastStore.success('Tarefa atualizada!')
    } else {
      const res = await choresApi.create({
        title,
        category: formCategory.value,
        frequency: formFrequency.value,
        nextDueDate: formNextDueDate.value,
        assignedUserId: formAssignedUserId.value || null,
        autoRotate: formFrequency.value !== 'once' ? formAutoRotate.value : false,
        isShared: effectiveScope.value === 'shared' && hasPartner.value,
        notes: formNotes.value.trim() || null,
      })
      applyResponse(res)
      toastStore.success('Nova tarefa cadastrada!')
    }
    drawerOpen.value = false
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao salvar tarefa.')
  } finally {
    savingForm.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
    <!-- Cabeçalho -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Afazeres da Casa
          </h1>
          <Badge variant="secondary" class="text-[11px] font-semibold">
            Casa & Rotina
          </Badge>
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Organize tarefas recorrentes, acompanhe prazos e mantenha a divisão equilibrada.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div
          v-if="hasPartner"
          class="inline-flex rounded-xl border border-border bg-card p-1"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              effectiveScope === 'shared'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="scopeFilter = 'shared'"
          >
            <Users class="h-3.5 w-3.5" />
            Rotina da Casa
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              effectiveScope === 'individual'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="scopeFilter = 'individual'"
          >
            Individual
          </button>
        </div>

        <Button variant="outline" size="sm" :disabled="refreshing" @click="load(true)">
          <RefreshCw class="mr-1.5 h-3.5 w-3.5" :class="{ 'animate-spin': refreshing }" />
          Atualizar
        </Button>

        <Button size="sm" @click="openCreateDrawer">
          <Plus class="mr-1.5 h-4 w-4" />
          Detalhar tarefa
        </Button>
      </div>
    </div>

    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-24 w-full rounded-2xl" />
      <Skeleton class="h-20 w-full rounded-2xl" />
      <Skeleton class="h-44 w-full rounded-2xl" />
    </div>

    <template v-else>
      <!-- Placar de Equilíbrio Mensal -->
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card class="border-border/80 lg:col-span-2">
          <CardContent class="p-4">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Sparkles class="h-4 w-4" />
                </div>
                <div>
                  <p class="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {{ hasPartner ? 'Equilíbrio da Casa no Mês' : 'Ritmo de Conclusões no Mês' }}
                  </p>
                  <p class="text-xs text-muted-foreground">
                    {{ totalMonthCompleted }} {{ totalMonthCompleted === 1 ? 'tarefa feita' : 'tarefas feitas' }} neste mês
                  </p>
                </div>
              </div>
              <Badge v-if="hasPartner" variant="outline" class="text-[11px]">
                <Repeat class="mr-1 h-3 w-3 text-primary" />
                Rodízio ativo disponível
              </Badge>
            </div>

            <div v-if="hasPartner && memberBalances.length >= 2" class="mt-3.5 space-y-2">
              <div class="flex items-center justify-between text-xs font-semibold">
                <span class="text-foreground">
                  {{ memberBalances[0]?.name }} · {{ memberBalances[0]?.count }} ({{ memberBalances[0]?.percentage }}%)
                </span>
                <span class="text-foreground">
                  {{ memberBalances[1]?.name }} · {{ memberBalances[1]?.count }} ({{ memberBalances[1]?.percentage }}%)
                </span>
              </div>
              <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="bg-primary transition-all duration-300"
                  :style="{
                    width:
                      totalMonthCompleted > 0
                        ? `${memberBalances[0]?.percentage ?? 50}%`
                        : '50%',
                  }"
                />
                <div
                  class="bg-sky-500/80 transition-all duration-300"
                  :style="{
                    width:
                      totalMonthCompleted > 0
                        ? `${memberBalances[1]?.percentage ?? 50}%`
                        : '50%',
                  }"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card class="border-border/80">
          <CardContent class="flex h-full items-center justify-between gap-3 p-4">
            <div>
              <p class="text-xs font-semibold text-muted-foreground">Para hoje ou atrasadas</p>
              <p class="mt-0.5 text-2xl font-bold text-foreground">
                {{ focusItems.length }}
              </p>
              <p class="mt-0.5 text-[11px] text-muted-foreground">
                {{ upcomingItems.length }} agendadas para os próximos dias
              </p>
            </div>
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              :class="
                focusItems.length === 0
                  ? 'bg-primary/15 text-primary'
                  : 'bg-amber-500/15 text-amber-500'
              "
            >
              <CheckCircle2 v-if="focusItems.length === 0" class="h-5 w-5" />
              <CalendarClock v-else class="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <!-- Adição Rápida + Sugestões de 1 Toque -->
      <Card class="border-border/80">
        <CardContent class="space-y-3 p-4">
          <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="handleQuickAdd">
            <input
              v-model="quickTitle"
              type="text"
              maxlength="140"
              placeholder="Adicionar tarefa rápida (ex.: Lavar roupas de cama, limpar box...)"
              class="flex h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div class="flex gap-2">
              <select
                v-model="quickFrequency"
                class="h-10 rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
                <option value="biweekly">Quinzenal</option>
                <option value="monthly">Mensal</option>
                <option value="once">Única</option>
              </select>
              <Button type="submit" class="h-10 shrink-0" :disabled="addingQuick || !quickTitle.trim()">
                <Loader2 v-if="addingQuick" class="mr-1.5 h-4 w-4 animate-spin" />
                <Plus v-else class="mr-1.5 h-4 w-4" />
                Adicionar
              </Button>
            </div>
          </form>

          <div v-if="starterSuggestions.length > 0" class="flex flex-wrap items-center gap-1.5">
            <span class="mr-1 text-[11px] font-semibold text-muted-foreground">
              Sugestões rápidas:
            </span>
            <button
              v-for="sug in starterSuggestions"
              :key="sug.title"
              type="button"
              class="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10"
              @click="handleAddStarter(sug)"
            >
              <Plus class="h-3 w-3 text-primary" />
              {{ sug.title }}
            </button>
          </div>
        </CardContent>
      </Card>

      <!-- Abas de Filtro -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            viewTab === 'focus'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card text-muted-foreground hover:text-foreground border border-border'
          "
          @click="viewTab = 'focus'"
        >
          Prioridade / Hoje
          <span class="rounded-full bg-background/20 px-1.5 py-0.5 text-[10px]">
            {{ focusItems.length }}
          </span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            viewTab === 'upcoming'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card text-muted-foreground hover:text-foreground border border-border'
          "
          @click="viewTab = 'upcoming'"
        >
          Próximas
          <span class="rounded-full bg-background/20 px-1.5 py-0.5 text-[10px]">
            {{ upcomingItems.length }}
          </span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            viewTab === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card text-muted-foreground hover:text-foreground border border-border'
          "
          @click="viewTab = 'all'"
        >
          Todas ativas ({{ activeItems.length }})
        </button>

        <button
          v-if="completedItems.length > 0"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            viewTab === 'done'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card text-muted-foreground hover:text-foreground border border-border'
          "
          @click="viewTab = 'done'"
        >
          Concluídas ({{ completedItems.length }})
        </button>
      </div>

      <!-- Lista de Tarefas -->
      <Card v-if="visibleItems.length === 0" class="border-dashed">
        <CardContent class="flex flex-col items-center justify-center py-12 text-center">
          <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <CheckCircle2 class="h-6 w-6" />
          </div>
          <p class="text-sm font-semibold text-foreground">
            Tudo em dia por aqui!
          </p>
          <p class="mt-1 max-w-sm text-xs text-muted-foreground">
            Adicione tarefas acima ou toque em uma sugestão rápida para organizar a rotina da casa.
          </p>
        </CardContent>
      </Card>

      <Card v-else class="border-border/80">
        <CardHeader class="pb-2 pt-4">
          <CardTitle class="text-sm font-bold text-foreground">
            {{
              viewTab === 'focus' && focusItems.length === 0
                ? 'Próximas tarefas programadas'
                : viewTab === 'done'
                  ? 'Tarefas únicas finalizadas'
                  : 'Checklist da rotina'
            }}
          </CardTitle>
        </CardHeader>
        <CardContent class="divide-y divide-border p-0">
          <div
            v-for="item in visibleItems"
            :key="item.id"
            class="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="flex min-w-0 items-start gap-3">
              <button
                v-if="!item.completed"
                type="button"
                class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 border-primary/60 bg-background text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                :disabled="completingIds.has(item.id)"
                title="Marcar como feita"
                @click="handleComplete(item)"
              >
                <Loader2 v-if="completingIds.has(item.id)" class="h-3.5 w-3.5 animate-spin" />
                <Check v-else class="h-3.5 w-3.5 opacity-70" />
              </button>

              <button
                v-else
                type="button"
                class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                title="Reabrir tarefa"
                @click="handleReopen(item)"
              >
                <Check class="h-3.5 w-3.5" />
              </button>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <TruncatedText
                    :text="item.title"
                    class="text-sm font-semibold"
                    :class="item.completed ? 'line-through text-muted-foreground' : 'text-foreground'"
                  />
                </div>

                <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" class="gap-1 text-[10px]">
                    <component :is="getCategoryMeta(item.category).icon" class="h-3 w-3" />
                    {{ getCategoryMeta(item.category).label }}
                  </Badge>

                  <Badge variant="outline" class="text-[10px]">
                    {{ FREQUENCY_LABELS[item.frequency] }}
                  </Badge>

                  <Badge
                    :variant="
                      item.isOverdue
                        ? 'destructive'
                        : item.isDueToday
                          ? 'default'
                          : 'outline'
                    "
                    class="text-[10px]"
                  >
                    {{ formatDueLabel(item) }}
                  </Badge>

                  <Badge
                    v-if="item.assignedUserName"
                    variant="secondary"
                    class="gap-1 text-[10px]"
                  >
                    <UserCheck class="h-3 w-3 text-primary" />
                    Vez de {{ item.assignedUserName }}
                  </Badge>

                  <Badge
                    v-if="item.autoRotate && hasPartner"
                    variant="outline"
                    class="gap-1 text-[10px] text-primary border-primary/40"
                  >
                    <Repeat class="h-2.5 w-2.5" />
                    Rodízio
                  </Badge>

                  <span
                    v-if="item.lastCompletedByName"
                    class="text-[11px] text-muted-foreground"
                  >
                    · Última vez por {{ item.lastCompletedByName }}
                  </span>
                </div>

                <p v-if="item.notes" class="mt-1 text-xs text-muted-foreground">
                  {{ item.notes }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center justify-end gap-1.5 pl-9 sm:pl-0">
              <Button
                v-if="!item.completed"
                size="sm"
                variant="outline"
                class="h-8 gap-1 text-xs"
                :disabled="completingIds.has(item.id)"
                @click="handleComplete(item)"
              >
                <Check class="h-3.5 w-3.5 text-primary" />
                Feito
              </Button>
              <Button
                size="icon"
                variant="ghost"
                class="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Editar"
                @click="openEditDrawer(item)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                class="h-8 w-8 text-muted-foreground hover:text-destructive"
                title="Excluir"
                @click="handleDelete(item)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </template>

    <!-- Gaveta Inferior: Criar ou Editar Tarefa -->
    <Sheet
      :open="drawerOpen"
      :title="editingChore ? 'Editar tarefa da casa' : 'Nova tarefa da casa'"
      description="Defina frequência, cômodo e rodízio opcional entre o casal."
      @update:open="drawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveForm">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">Nome da tarefa</label>
          <input
            v-model="formTitle"
            type="text"
            maxlength="140"
            required
            placeholder="Ex.: Limpar filtros do ar condicionado"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Ambiente</label>
            <select
              v-model="formCategory"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option v-for="c in CATEGORY_META" :key="c.value" :value="c.value">
                {{ c.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Frequência</label>
            <select
              v-model="formFrequency"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="daily">Diária</option>
              <option value="weekly">Semanal</option>
              <option value="biweekly">Quinzenal</option>
              <option value="monthly">Mensal</option>
              <option value="once">Única</option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Próxima data</label>
            <input
              v-model="formNextDueDate"
              type="date"
              required
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div v-if="hasPartner && effectiveScope === 'shared'" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Responsável da vez</label>
            <select
              v-model="formAssignedUserId"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Qualquer pessoa da casa</option>
              <option v-for="m in householdMembers" :key="m.id" :value="m.id">
                {{ m.name }}{{ m.isMe ? ' (você)' : '' }}
              </option>
            </select>
          </div>

          <div v-if="formFrequency !== 'once'" class="flex items-end">
            <label
              class="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 text-xs font-medium text-foreground"
            >
              <input
                v-model="formAutoRotate"
                type="checkbox"
                class="h-4 w-4 rounded border-input accent-primary"
              />
              Alternar vez automaticamente ao concluir
            </label>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">Observações (opcional)</label>
          <input
            v-model="formNotes"
            type="text"
            maxlength="240"
            placeholder="Ex.: Usar produto neutro no piso..."
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="drawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingForm">
            {{ savingForm ? 'Salvando...' : 'Salvar tarefa' }}
          </Button>
        </div>
      </form>
    </Sheet>
  </div>
</template>
