<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  suggestionsApi,
  type SuggestionCategory,
  type SuggestionItem,
  type SuggestionStatus,
} from '@/api/suggestions.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useToastStore } from '@/stores/toast/toast.store'
import {
  Bug,
  CheckCircle2,
  ChevronUp,
  Clock,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Palette,
  Pencil,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-vue-next'

const authStore = useAuthStore()
const toastStore = useToastStore()

const loading = ref(true)
const items = ref<SuggestionItem[]>([])
const activeFilter = ref<'all' | 'mine' | 'planned' | 'done'>('all')
const votingIds = ref<Set<string>>(new Set())

// Gaveta de Criar / Editar Sugestão
const formOpen = ref(false)
const editingItem = ref<SuggestionItem | null>(null)
const formCategory = ref<SuggestionCategory>('feature')
const formTitle = ref('')
const formDescription = ref('')
const savingForm = ref(false)

// Gaveta Admin: Status e Resposta Oficial
const adminSheetOpen = ref(false)
const adminTarget = ref<SuggestionItem | null>(null)
const adminStatus = ref<SuggestionStatus>('open')
const adminNote = ref('')
const savingAdmin = ref(false)

// Gaveta Excluir
const deleteOpen = ref(false)
const itemToDelete = ref<SuggestionItem | null>(null)
const deleting = ref(false)

const CATEGORY_OPTIONS: Array<{
  value: SuggestionCategory
  label: string
  icon: any
}> = [
  { value: 'feature', label: 'Nova funcionalidade', icon: Rocket },
  { value: 'improvement', label: 'Melhoria', icon: Sparkles },
  { value: 'ui', label: 'Visual / Usabilidade', icon: Palette },
  { value: 'bug', label: 'Problema / Ajuste', icon: Bug },
]

const STATUS_OPTIONS: Array<{
  value: SuggestionStatus
  label: string
}> = [
  { value: 'open', label: 'Aberta' },
  { value: 'under_review', label: 'Em análise' },
  { value: 'planned', label: 'Planejada' },
  { value: 'done', label: 'Concluída' },
  { value: 'declined', label: 'Arquivada' },
]

const filteredItems = computed(() => {
  if (activeFilter.value === 'mine') {
    return items.value.filter((i) => i.isMine)
  }
  if (activeFilter.value === 'planned') {
    return items.value.filter((i) => i.status === 'planned' || i.status === 'under_review')
  }
  if (activeFilter.value === 'done') {
    return items.value.filter((i) => i.status === 'done')
  }
  return items.value
})

const counts = computed(() => ({
  all: items.value.length,
  mine: items.value.filter((i) => i.isMine).length,
  planned: items.value.filter((i) => i.status === 'planned' || i.status === 'under_review').length,
  done: items.value.filter((i) => i.status === 'done').length,
}))

function categoryLabel(cat: SuggestionCategory): string {
  return CATEGORY_OPTIONS.find((c) => c.value === cat)?.label || 'Sugestão'
}

function statusMeta(st: SuggestionStatus): {
  label: string
  variant: 'secondary' | 'warning' | 'default' | 'success' | 'outline'
} {
  if (st === 'under_review') return { label: 'Em análise', variant: 'warning' }
  if (st === 'planned') return { label: 'Planejada', variant: 'default' }
  if (st === 'done') return { label: 'Concluída', variant: 'success' }
  if (st === 'declined') return { label: 'Arquivada', variant: 'outline' }
  return { label: 'Aberta', variant: 'secondary' }
}

function formatDateBr(iso: string): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso.slice(0, 10)
  }
}

async function fetchSuggestions() {
  loading.value = true
  try {
    items.value = await suggestionsApi.list()
  } catch (err) {
    toastStore.error(
      err instanceof Error ? err.message : 'Não foi possível carregar as sugestões.',
    )
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editingItem.value = null
  formCategory.value = 'feature'
  formTitle.value = ''
  formDescription.value = ''
  formOpen.value = true
}

function openEdit(item: SuggestionItem) {
  editingItem.value = item
  formCategory.value = item.category
  formTitle.value = item.title
  formDescription.value = item.description
  formOpen.value = true
}

async function handleSubmitForm() {
  const title = formTitle.value.trim()
  const description = formDescription.value.trim()
  if (title.length < 3) {
    toastStore.error('Informe um título curto para a sugestão.')
    return
  }
  if (description.length < 5) {
    toastStore.error('Explique um pouco melhor sua ideia na descrição.')
    return
  }

  savingForm.value = true
  try {
    if (editingItem.value) {
      const updated = await suggestionsApi.update(editingItem.value.id, {
        title,
        description,
        category: formCategory.value,
      })
      if (updated) {
        items.value = items.value.map((i) => (i.id === updated.id ? updated : i))
      } else {
        await fetchSuggestions()
      }
      toastStore.success('Sugestão atualizada!')
    } else {
      await suggestionsApi.create({
        title,
        description,
        category: formCategory.value,
      })
      await fetchSuggestions()
      toastStore.success('Sugestão enviada! Valeu por contribuir.')
    }
    formOpen.value = false
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao salvar sugestão.')
  } finally {
    savingForm.value = false
  }
}

async function handleToggleVote(item: SuggestionItem) {
  if (votingIds.value.has(item.id)) return
  votingIds.value.add(item.id)

  const prevVoted = item.votedByMe
  const prevCount = item.votesCount
  item.votedByMe = !prevVoted
  item.votesCount = Math.max(0, prevCount + (prevVoted ? -1 : 1))

  try {
    const res = await suggestionsApi.toggleVote(item.id)
    item.votedByMe = res.votedByMe
    item.votesCount = res.votesCount
  } catch (err) {
    item.votedByMe = prevVoted
    item.votesCount = prevCount
    toastStore.error(err instanceof Error ? err.message : 'Não foi possível registrar seu apoio.')
  } finally {
    votingIds.value.delete(item.id)
  }
}

function openAdminManage(item: SuggestionItem) {
  adminTarget.value = item
  adminStatus.value = item.status
  adminNote.value = item.adminNote || ''
  adminSheetOpen.value = true
}

async function handleSaveAdmin() {
  if (!adminTarget.value || savingAdmin.value) return
  savingAdmin.value = true
  try {
    await suggestionsApi.update(adminTarget.value.id, {
      status: adminStatus.value,
      adminNote: adminNote.value.trim() || null,
    })
    adminSheetOpen.value = false
    await fetchSuggestions()
    toastStore.success('Status e retorno atualizados!')
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao atualizar sugestão.')
  } finally {
    savingAdmin.value = false
  }
}

function openDelete(item: SuggestionItem) {
  itemToDelete.value = item
  deleteOpen.value = true
}

async function handleConfirmDelete() {
  if (!itemToDelete.value || deleting.value) return
  deleting.value = true
  try {
    const removedId = itemToDelete.value.id
    await suggestionsApi.remove(removedId)
    items.value = items.value.filter((i) => i.id !== removedId)
    deleteOpen.value = false
    itemToDelete.value = null
    toastStore.success('Sugestão removida.')
  } catch (err) {
    toastStore.error(err instanceof Error ? err.message : 'Erro ao remover sugestão.')
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  fetchSuggestions()
})
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
    <!-- Cabeçalho -->
    <header class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <h1 class="text-xl font-bold tracking-tight text-foreground">
            Sugestões & Ideias
          </h1>
          <Badge variant="secondary" class="text-[11px]">
            {{ counts.all }}
          </Badge>
        </div>
        <p class="text-xs text-muted-foreground">
          Sentiu falta de algo ou pensou numa melhoria? Mande sua ideia aqui e vote nas sugestões que mais fazem sentido para você.
        </p>
      </div>

      <Button size="sm" class="gap-1.5 self-start sm:self-auto shrink-0" @click="openCreate">
        <Plus class="h-4 w-4" />
        <span>Nova sugestão</span>
      </Button>
    </header>

    <!-- Filtros Rápidos -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
        :class="
          activeFilter === 'all'
            ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-2xs'
            : 'border-border bg-card text-muted-foreground hover:text-foreground'
        "
        @click="activeFilter = 'all'"
      >
        <span>Todas</span>
        <span class="opacity-80">({{ counts.all }})</span>
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
        :class="
          activeFilter === 'mine'
            ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-2xs'
            : 'border-border bg-card text-muted-foreground hover:text-foreground'
        "
        @click="activeFilter = 'mine'"
      >
        <span>Minhas</span>
        <span class="opacity-80">({{ counts.mine }})</span>
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
        :class="
          activeFilter === 'planned'
            ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-2xs'
            : 'border-border bg-card text-muted-foreground hover:text-foreground'
        "
        @click="activeFilter = 'planned'"
      >
        <Clock class="h-3.5 w-3.5" />
        <span>No radar</span>
        <span class="opacity-80">({{ counts.planned }})</span>
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
        :class="
          activeFilter === 'done'
            ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-2xs'
            : 'border-border bg-card text-muted-foreground hover:text-foreground'
        "
        @click="activeFilter = 'done'"
      >
        <CheckCircle2 class="h-3.5 w-3.5" />
        <span>Concluídas</span>
        <span class="opacity-80">({{ counts.done }})</span>
      </button>
    </div>

    <!-- Skeleton -->
    <div v-if="loading" class="space-y-3">
      <Skeleton v-for="n in 3" :key="n" class="h-28 w-full rounded-xl" />
    </div>

    <!-- Empty State -->
    <Card v-else-if="filteredItems.length === 0" class="border-dashed">
      <CardContent class="flex flex-col items-center justify-center py-12 text-center">
        <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Lightbulb class="h-5 w-5" />
        </div>
        <h3 class="text-sm font-semibold text-foreground">
          {{
            activeFilter === 'all'
              ? 'Seja a primeira pessoa a enviar uma sugestão!'
              : 'Nenhuma sugestão encontrada neste filtro'
          }}
        </h3>
        <p class="mt-1 max-w-sm text-xs text-muted-foreground">
          {{
            activeFilter === 'all'
              ? 'Conte o que deixaria seu controle financeiro ainda mais prático no dia a dia.'
              : 'Troque o filtro acima ou cadastre uma nova ideia agora.'
          }}
        </p>
        <Button size="sm" class="mt-4 gap-1.5" @click="openCreate">
          <MessageSquarePlus class="h-4 w-4" />
          <span>Enviar sugestão</span>
        </Button>
      </CardContent>
    </Card>

    <!-- Lista de Sugestões -->
    <div v-else class="space-y-3">
      <Card
        v-for="item in filteredItems"
        :key="item.id"
        class="transition-colors hover:border-border/90"
      >
        <CardContent class="flex items-start gap-3.5 p-4 sm:p-5">
          <!-- Botão de Apoio / Voto (+1) -->
          <button
            type="button"
            class="flex min-w-[3rem] flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center transition-all shrink-0"
            :class="
              item.votedByMe
                ? 'border-primary/50 bg-primary/15 text-primary font-bold shadow-2xs'
                : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
            "
            :title="item.votedByMe ? 'Remover meu apoio' : 'Apoiar esta ideia'"
            @click="handleToggleVote(item)"
          >
            <ChevronUp class="h-4 w-4" />
            <span class="text-xs leading-tight">{{ item.votesCount }}</span>
          </button>

          <!-- Conteúdo da Sugestão -->
          <div class="min-w-0 flex-1 space-y-2">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="space-y-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-sm font-semibold text-foreground">
                    {{ item.title }}
                  </h2>
                  <Badge :variant="statusMeta(item.status).variant" class="text-[10px] px-1.5 py-0">
                    {{ statusMeta(item.status).label }}
                  </Badge>
                  <Badge variant="outline" class="text-[10px] px-1.5 py-0 font-normal text-muted-foreground">
                    {{ categoryLabel(item.category) }}
                  </Badge>
                </div>
              </div>

              <!-- Ações do Autor ou Admin -->
              <div
                v-if="item.isMine || authStore.isAdmin"
                class="flex items-center gap-1 shrink-0"
              >
                <Button
                  v-if="authStore.isAdmin"
                  variant="outline"
                  size="xs"
                  class="gap-1 h-7 text-[11px]"
                  title="Atualizar status ou responder"
                  @click="openAdminManage(item)"
                >
                  <ShieldCheck class="h-3 w-3 text-primary" />
                  <span>Responder</span>
                </Button>

                <Button
                  v-if="(item.isMine && item.status === 'open') || authStore.isAdmin"
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-foreground"
                  title="Editar sugestão"
                  @click="openEdit(item)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-destructive"
                  title="Excluir sugestão"
                  @click="openDelete(item)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <p class="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
              {{ item.description }}
            </p>

            <!-- Retorno Oficial do Admin -->
            <div
              v-if="item.adminNote"
              class="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs"
            >
              <span class="font-semibold text-primary block mb-0.5">
                Retorno do DuoPact:
              </span>
              <p class="whitespace-pre-line text-foreground/90 leading-relaxed">
                {{ item.adminNote }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] text-muted-foreground/85">
              <span>
                Enviada por <strong class="font-medium text-foreground/85">{{ item.isMine ? 'Você' : item.authorName }}</strong>
              </span>
              <span v-if="authStore.isAdmin && item.authorEmail" class="text-muted-foreground/70">
                ({{ item.authorEmail }})
              </span>
              <span>· {{ formatDateBr(item.createdAt) }}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Gaveta Inferior: Nova / Editar Sugestão -->
    <Sheet
      :open="formOpen"
      :title="editingItem ? 'Editar sugestão' : 'Nova sugestão'"
      description="Descreva sua ideia de forma direta para avaliarmos e priorizarmos nas próximas entregas."
      @update:open="formOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSubmitForm">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Tipo de sugestão
          </label>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="cat in CATEGORY_OPTIONS"
              :key="cat.value"
              type="button"
              class="flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors"
              :class="
                formCategory === cat.value
                  ? 'border-primary bg-primary/10 text-foreground font-semibold'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              "
              @click="formCategory = cat.value"
            >
              <component
                :is="cat.icon"
                class="h-3.5 w-3.5 shrink-0"
                :class="formCategory === cat.value ? 'text-primary' : 'text-muted-foreground'"
              />
              <span class="truncate">{{ cat.label }}</span>
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Título resumido
          </label>
          <input
            v-model="formTitle"
            type="text"
            maxlength="120"
            required
            placeholder="Ex.: Filtro por categoria nas contas do mês"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Detalhes da ideia
          </label>
          <textarea
            v-model="formDescription"
            rows="4"
            maxlength="1500"
            required
            placeholder="Conte como você imagina isso funcionando ou qual dificuldade quer resolver..."
            class="w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="formOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" class="gap-1.5" :disabled="savingForm">
            <Loader2 v-if="savingForm" class="h-3.5 w-3.5 animate-spin" />
            <span>{{ savingForm ? 'Salvando...' : editingItem ? 'Salvar alterações' : 'Publicar sugestão' }}</span>
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- Gaveta Inferior (Admin): Responder e Mudar Status -->
    <Sheet
      :open="adminSheetOpen"
      :title="adminTarget ? `Responder: ${adminTarget.title}` : 'Gerenciar sugestão'"
      description="Atualize o andamento da ideia e deixe um retorno visível no mural."
      @update:open="adminSheetOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveAdmin">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Status da sugestão
          </label>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="st in STATUS_OPTIONS"
              :key="st.value"
              type="button"
              class="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
              :class="
                adminStatus === st.value
                  ? 'border-primary bg-primary text-primary-foreground font-semibold'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              "
              @click="adminStatus = st.value"
            >
              {{ st.label }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">
            Retorno oficial (opcional)
          </label>
          <textarea
            v-model="adminNote"
            rows="3"
            maxlength="600"
            placeholder="Ex.: Ótima sugestão! Já entrou no planejamento da próxima atualização."
            class="w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="adminSheetOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingAdmin">
            {{ savingAdmin ? 'Salvando...' : 'Salvar status e retorno' }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- Gaveta Inferior: Confirmar Exclusão -->
    <Sheet
      :open="deleteOpen"
      :title="itemToDelete ? `Excluir sugestão?` : 'Excluir sugestão'"
      description="Essa ação removerá a sugestão e os votos de apoio vinculados a ela."
      @update:open="deleteOpen = $event"
    >
      <div class="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" @click="deleteOpen = false">
          Cancelar
        </Button>
        <Button
          variant="destructive"
          size="sm"
          :disabled="deleting"
          @click="handleConfirmDelete"
        >
          {{ deleting ? 'Excluindo...' : 'Confirmar exclusão' }}
        </Button>
      </div>
    </Sheet>
  </div>
</template>
