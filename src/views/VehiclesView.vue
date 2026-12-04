<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  vehiclesApi,
  type VehicleFuelType,
  type VehicleItem,
  type VehicleRecord,
  type VehicleRecordType,
} from '@/api/vehicles.api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { useToastStore } from '@/stores/toast/toast.store'
import { formatCurrency } from '@/utils/month'
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  FileText,
  Fuel,
  Gauge,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Users,
  Wrench,
} from 'lucide-vue-next'

const toastStore = useToastStore()

const loading = ref(true)
const todayDate = ref('')
const hasPartner = ref(false)
const vehiclesList = ref<VehicleItem[]>([])
const selectedVehicleId = ref<string>('')
const recordFilter = ref<'all' | VehicleRecordType>('all')

// Vehicle Drawer
const vehicleDrawerOpen = ref(false)
const editingVehicle = ref<VehicleItem | null>(null)
const vName = ref('')
const vBrandModel = ref('')
const vPlate = ref('')
const vYear = ref<number | ''>('')
const vFuelType = ref<VehicleFuelType>('flex')
const vCurrentKm = ref<number | ''>(0)
const vIsShared = ref(true)
const vNotes = ref('')
const savingVehicle = ref(false)

// Quick KM Drawer
const kmDrawerOpen = ref(false)
const quickKmValue = ref<number | ''>(0)
const savingKm = ref(false)

// Service Record Drawer
const recordDrawerOpen = ref(false)
const rType = ref<VehicleRecordType>('manutencao')
const rTitle = ref('')
const rServiceDate = ref('')
const rKmAtService = ref<number | ''>('')
const rCost = ref<number | ''>('')
const rNextDueKm = ref<number | ''>('')
const rNextDueDate = ref('')
const rShopName = ref('')
const rNotes = ref('')
const rRecordExpense = ref(false)
const savingRecord = ref(false)

const FUEL_LABELS: Record<VehicleFuelType, string> = {
  flex: 'Flex',
  gasolina: 'Gasolina',
  etanol: 'Etanol',
  diesel: 'Diesel',
  hibrido: 'Híbrido',
  eletrico: 'Elétrico',
}

const RECORD_TYPE_META: Record<
  VehicleRecordType,
  { label: string; icon: any; badgeClass: string }
> = {
  manutencao: {
    label: 'Revisão & Manutenção',
    icon: Wrench,
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  },
  documento: {
    label: 'Documento & Seguro',
    icon: FileText,
    badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  },
  abastecimento: {
    label: 'Abastecimento',
    icon: Fuel,
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  },
  estetica: {
    label: 'Estética & Outros',
    icon: Sparkles,
    badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
  },
}

const SERVICE_PRESETS: Array<{ title: string; type: VehicleRecordType; addKm?: number }> = [
  { title: 'Troca de óleo e filtros', type: 'manutencao', addKm: 10000 },
  { title: 'Revisão periódica completa', type: 'manutencao', addKm: 10000 },
  { title: 'Alinhamento e balanceamento', type: 'manutencao', addKm: 10000 },
  { title: 'Pastilhas e fluido de freio', type: 'manutencao', addKm: 20000 },
  { title: 'Troca de bateria', type: 'manutencao' },
  { title: 'IPVA e Licenciamento', type: 'documento' },
  { title: 'Renovação de seguro', type: 'documento' },
  { title: 'Lavagem completa', type: 'estetica' },
]

function formatKm(km: number | null | undefined): string {
  if (km == null) return '0 km'
  return `${new Intl.NumberFormat('pt-BR').format(Math.round(km))} km`
}

function formatBrDate(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const activeVehicle = computed<VehicleItem | null>(() => {
  if (vehiclesList.value.length === 0) return null
  return (
    vehiclesList.value.find((v) => v.id === selectedVehicleId.value) ??
    vehiclesList.value[0] ??
    null
  )
})

const filteredRecords = computed<VehicleRecord[]>(() => {
  const v = activeVehicle.value
  if (!v) return []
  if (recordFilter.value === 'all') return v.records
  return v.records.filter((r) => r.type === recordFilter.value)
})

const urgentAlertsCount = computed(() => {
  const v = activeVehicle.value
  if (!v) return 0
  return v.alerts.filter((a) => a.severity === 'overdue' || a.severity === 'soon').length
})

function applyResponse(res: Awaited<ReturnType<typeof vehiclesApi.getAll>>) {
  todayDate.value = res.todayDate
  hasPartner.value = res.hasPartner
  vehiclesList.value = res.vehicles
  if (
    res.vehicles.length > 0 &&
    !res.vehicles.some((v) => v.id === selectedVehicleId.value)
  ) {
    selectedVehicleId.value = res.vehicles[0]!.id
  }
}

async function load() {
  loading.value = true
  try {
    const res = await vehiclesApi.getAll()
    applyResponse(res)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao carregar veículos.')
  } finally {
    loading.value = false
  }
}

onMounted(() => load())

function openNewVehicleDrawer() {
  editingVehicle.value = null
  vName.value = ''
  vBrandModel.value = ''
  vPlate.value = ''
  vYear.value = ''
  vFuelType.value = 'flex'
  vCurrentKm.value = 0
  vIsShared.value = hasPartner.value
  vNotes.value = ''
  vehicleDrawerOpen.value = true
}

function openEditVehicleDrawer(v: VehicleItem) {
  editingVehicle.value = v
  vName.value = v.name
  vBrandModel.value = v.brandModel || ''
  vPlate.value = v.plate || ''
  vYear.value = v.year ?? ''
  vFuelType.value = v.fuelType
  vCurrentKm.value = v.currentKm
  vIsShared.value = v.isShared
  vNotes.value = v.notes || ''
  vehicleDrawerOpen.value = true
}

async function handleSaveVehicle() {
  const name = vName.value.trim()
  if (!name || savingVehicle.value) return
  savingVehicle.value = true
  try {
    const payload = {
      name,
      brandModel: vBrandModel.value.trim() || null,
      plate: vPlate.value.trim() || null,
      year: vYear.value !== '' ? Number(vYear.value) : null,
      fuelType: vFuelType.value,
      currentKm: vCurrentKm.value !== '' ? Number(vCurrentKm.value) : 0,
      isShared: hasPartner.value ? vIsShared.value : false,
      notes: vNotes.value.trim() || null,
    }
    if (editingVehicle.value) {
      const res = await vehiclesApi.updateVehicle(editingVehicle.value.id, payload)
      applyResponse(res)
      toastStore.success('Veículo atualizado!')
    } else {
      const prevIds = new Set(vehiclesList.value.map((x) => x.id))
      const res = await vehiclesApi.createVehicle(payload)
      applyResponse(res)
      const created = res.vehicles.find((x) => !prevIds.has(x.id))
      if (created) selectedVehicleId.value = created.id
      toastStore.success('Veículo adicionado à garagem!')
    }
    vehicleDrawerOpen.value = false
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao salvar veículo.')
  } finally {
    savingVehicle.value = false
  }
}

async function handleDeleteVehicle(v: VehicleItem) {
  try {
    const res = await vehiclesApi.removeVehicle(v.id)
    applyResponse(res)
    toastStore.success('Veículo removido da garagem.')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao remover veículo.')
  }
}

function openQuickKmDrawer() {
  if (!activeVehicle.value) return
  quickKmValue.value = activeVehicle.value.currentKm
  kmDrawerOpen.value = true
}

async function handleSaveQuickKm() {
  const v = activeVehicle.value
  if (!v || savingKm.value || quickKmValue.value === '') return
  savingKm.value = true
  try {
    const res = await vehiclesApi.updateVehicle(v.id, {
      currentKm: Number(quickKmValue.value),
    })
    applyResponse(res)
    kmDrawerOpen.value = false
    toastStore.success('Quilometragem atualizada!')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao atualizar quilometragem.')
  } finally {
    savingKm.value = false
  }
}

function openNewRecordDrawer() {
  const v = activeVehicle.value
  if (!v) return
  rType.value = 'manutencao'
  rTitle.value = ''
  rServiceDate.value = todayDate.value || new Date().toISOString().slice(0, 10)
  rKmAtService.value = v.currentKm > 0 ? v.currentKm : ''
  rCost.value = ''
  rNextDueKm.value = ''
  rNextDueDate.value = ''
  rShopName.value = ''
  rNotes.value = ''
  rRecordExpense.value = false
  recordDrawerOpen.value = true
}

function applyServicePreset(preset: { title: string; type: VehicleRecordType; addKm?: number }) {
  rTitle.value = preset.title
  rType.value = preset.type
  if (preset.addKm && activeVehicle.value) {
    const baseKm = rKmAtService.value !== '' ? Number(rKmAtService.value) : activeVehicle.value.currentKm
    if (baseKm > 0) {
      rNextDueKm.value = baseKm + preset.addKm
    }
  }
}

function addKmOffset(delta: number) {
  const baseKm =
    rKmAtService.value !== ''
      ? Number(rKmAtService.value)
      : (activeVehicle.value?.currentKm ?? 0)
  rNextDueKm.value = Math.max(0, baseKm) + delta
}

async function handleSaveRecord() {
  const v = activeVehicle.value
  const title = rTitle.value.trim()
  if (!v || !title || savingRecord.value) return
  savingRecord.value = true
  try {
    const costNum = rCost.value !== '' && Number(rCost.value) > 0 ? Number(rCost.value) : null
    const res = await vehiclesApi.createRecord(v.id, {
      type: rType.value,
      title,
      serviceDate: rServiceDate.value,
      kmAtService: rKmAtService.value !== '' ? Number(rKmAtService.value) : null,
      cost: costNum,
      nextDueKm: rNextDueKm.value !== '' ? Number(rNextDueKm.value) : null,
      nextDueDate: rNextDueDate.value || null,
      shopName: rShopName.value.trim() || null,
      notes: rNotes.value.trim() || null,
      recordExpense: Boolean(rRecordExpense.value && costNum != null && costNum > 0),
    })
    applyResponse(res)
    recordDrawerOpen.value = false
    toastStore.success(
      rRecordExpense.value && costNum
        ? 'Serviço salvo no histórico e lançado nas Finanças!'
        : 'Registro salvo no histórico do veículo!',
    )
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao registrar histórico.')
  } finally {
    savingRecord.value = false
  }
}

async function handleDeleteRecord(rec: VehicleRecord) {
  if (!activeVehicle.value) return
  try {
    const res = await vehiclesApi.removeRecord(activeVehicle.value.id, rec.id)
    applyResponse(res)
    toastStore.success('Registro removido do histórico.')
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao excluir registro.')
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
            Histórico do Carro
          </h1>
          <Badge variant="secondary" class="text-[11px] font-semibold">
            Casa & Rotina
          </Badge>
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Controle revisões por KM ou data, documentos, oficinas e gastos da garagem.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" @click="openNewVehicleDrawer">
          <Car class="mr-1.5 h-3.5 w-3.5" />
          Novo veículo
        </Button>

        <Button v-if="activeVehicle" size="sm" @click="openNewRecordDrawer">
          <Plus class="mr-1.5 h-4 w-4" />
          Registrar serviço
        </Button>
      </div>
    </div>

    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-28 w-full rounded-2xl" />
      <Skeleton class="h-52 w-full rounded-2xl" />
    </div>

    <!-- Estado Vazio: Nenhum Veículo Cadastrado -->
    <Card v-else-if="!activeVehicle" class="border-dashed">
      <CardContent class="flex flex-col items-center justify-center py-14 text-center">
        <div class="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <Car class="h-7 w-7" />
        </div>
        <h2 class="text-base font-bold text-foreground">
          Sua garagem ainda está vazia
        </h2>
        <p class="mt-1 max-w-md text-xs text-muted-foreground sm:text-sm">
          Cadastre o carro ou a moto da casa para acompanhar trocas de óleo, revisões por quilometragem, seguro e IPVA sem esquecer prazos.
        </p>
        <Button class="mt-4" size="sm" @click="openNewVehicleDrawer">
          <Plus class="mr-1.5 h-4 w-4" />
          Cadastrar primeiro veículo
        </Button>
      </CardContent>
    </Card>

    <template v-else>
      <!-- Seletor de Veículos (quando há mais de um) -->
      <div v-if="vehiclesList.length > 1" class="flex flex-wrap items-center gap-2">
        <button
          v-for="v in vehiclesList"
          :key="v.id"
          type="button"
          class="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors"
          :class="
            v.id === activeVehicle.id
              ? 'border-primary bg-primary text-primary-foreground shadow-sm'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          "
          @click="selectedVehicleId = v.id"
        >
          <Car class="h-3.5 w-3.5" />
          <span>{{ v.name }}</span>
          <span v-if="v.plate" class="rounded bg-background/20 px-1.5 py-0.5 text-[10px]">
            {{ v.plate }}
          </span>
        </button>
      </div>

      <!-- Cards de Resumo do Veículo Ativo -->
      <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
        <!-- Dados & Odômetro -->
        <Card class="border-border/80">
          <CardContent class="p-4">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <TruncatedText
                    :text="activeVehicle.name"
                    class="text-base font-bold text-foreground"
                  />
                  <Badge v-if="activeVehicle.isShared && hasPartner" variant="secondary" class="text-[10px]">
                    <Users class="mr-1 h-2.5 w-2.5" />
                    Casal
                  </Badge>
                </div>
                <p class="mt-0.5 text-xs text-muted-foreground">
                  {{
                    [
                      activeVehicle.brandModel,
                      activeVehicle.year ? String(activeVehicle.year) : null,
                      FUEL_LABELS[activeVehicle.fuelType],
                      activeVehicle.plate,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Editar veículo"
                  @click="openEditVehicleDrawer(activeVehicle)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                  title="Remover veículo"
                  @click="handleDeleteVehicle(activeVehicle)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div class="mt-3 flex items-center justify-between rounded-xl border border-border/70 bg-muted/25 px-3 py-2">
              <div class="flex items-center gap-2">
                <Gauge class="h-4 w-4 text-primary" />
                <div>
                  <p class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    KM Atual
                  </p>
                  <p class="text-sm font-bold text-foreground">
                    {{ formatKm(activeVehicle.currentKm) }}
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" class="h-7 text-[11px]" @click="openQuickKmDrawer">
                Atualizar KM
              </Button>
            </div>
          </CardContent>
        </Card>

        <!-- Investimento / Gastos no Ano -->
        <Card class="border-border/80">
          <CardContent class="flex h-full flex-col justify-between p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold text-muted-foreground">
                Gastos registrados no ano
              </p>
              <Receipt class="h-4 w-4 text-primary" />
            </div>
            <div class="mt-2">
              <p class="text-2xl font-bold text-foreground tabular-nums">
                {{ formatCurrency(activeVehicle.totalSpentYear) }}
              </p>
              <p class="mt-1 text-xs text-muted-foreground">
                Histórico acumulado:
                <span class="font-semibold text-foreground tabular-nums">
                  {{ formatCurrency(activeVehicle.totalSpentAllTime) }}
                </span>
              </p>
            </div>
          </CardContent>
        </Card>

        <!-- Saúde & Próximos Lembretes -->
        <Card class="border-border/80">
          <CardContent class="flex h-full flex-col justify-between p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold text-muted-foreground">
                Saúde das revisões
              </p>
              <AlertTriangle
                v-if="urgentAlertsCount > 0"
                class="h-4 w-4 text-amber-500"
              />
              <CheckCircle2 v-else class="h-4 w-4 text-primary" />
            </div>
            <div class="mt-2">
              <p class="text-lg font-bold text-foreground">
                {{
                  urgentAlertsCount > 0
                    ? `${urgentAlertsCount} ${urgentAlertsCount === 1 ? 'atenção próxima' : 'atenções próximas'}`
                    : 'Tudo em dia!'
                }}
              </p>
              <p class="mt-1 text-xs text-muted-foreground">
                {{ activeVehicle.records.length }}
                {{ activeVehicle.records.length === 1 ? 'serviço salvo' : 'serviços salvos' }} no histórico
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <!-- Painel de Lembretes de Próximas Revisões (KM ou Data) -->
      <Card v-if="activeVehicle.alerts.length > 0" class="border-border/80">
        <CardHeader class="pb-2 pt-4">
          <CardTitle class="text-sm font-bold text-foreground">
            Próximas revisões e renovações monitoradas
          </CardTitle>
        </CardHeader>
        <CardContent class="grid grid-cols-1 gap-2.5 p-4 pt-1 sm:grid-cols-2">
          <div
            v-for="alert in activeVehicle.alerts"
            :key="alert.recordId"
            class="flex items-center justify-between gap-3 rounded-xl border p-3"
            :class="
              alert.severity === 'overdue'
                ? 'border-destructive/40 bg-destructive/10'
                : alert.severity === 'soon'
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-border/70 bg-muted/20'
            "
          >
            <div class="min-w-0">
              <TruncatedText :text="alert.title" class="text-xs font-bold text-foreground" />
              <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span v-if="alert.nextDueKm != null">
                  Meta: {{ formatKm(alert.nextDueKm) }}
                </span>
                <span v-if="alert.nextDueDate">
                  Data: {{ formatBrDate(alert.nextDueDate) }}
                </span>
              </div>
            </div>

            <div class="shrink-0 text-right">
              <Badge
                :variant="
                  alert.severity === 'overdue'
                    ? 'destructive'
                    : alert.severity === 'soon'
                      ? 'default'
                      : 'outline'
                "
                class="text-[10px]"
              >
                <template v-if="alert.kmRemaining != null && alert.kmRemaining <= 0">
                  Passou {{ formatKm(Math.abs(alert.kmRemaining)) }}
                </template>
                <template v-else-if="alert.daysRemaining != null && alert.daysRemaining < 0">
                  Venceu há {{ Math.abs(alert.daysRemaining) }}d
                </template>
                <template v-else-if="alert.kmRemaining != null">
                  Faltam {{ formatKm(alert.kmRemaining) }}
                </template>
                <template v-else-if="alert.daysRemaining != null">
                  Em {{ alert.daysRemaining }} dias
                </template>
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Filtros da Linha do Tempo -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            recordFilter === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          "
          @click="recordFilter = 'all'"
        >
          Todos ({{ activeVehicle.records.length }})
        </button>
        <button
          v-for="(meta, key) in RECORD_TYPE_META"
          :key="key"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            recordFilter === key
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground hover:text-foreground'
          "
          @click="recordFilter = key"
        >
          <component :is="meta.icon" class="h-3.5 w-3.5" />
          {{ meta.label }}
        </button>
      </div>

      <!-- Histórico de Serviços -->
      <Card v-if="filteredRecords.length === 0" class="border-dashed">
        <CardContent class="flex flex-col items-center justify-center py-10 text-center">
          <Wrench class="mb-2 h-6 w-6 text-muted-foreground" />
          <p class="text-sm font-semibold text-foreground">
            Nenhum registro encontrado neste filtro
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            Registre revisões, trocas de óleo, abastecimentos ou documentos para montar o dossiê do veículo.
          </p>
          <Button variant="outline" size="sm" class="mt-3" @click="openNewRecordDrawer">
            <Plus class="mr-1.5 h-3.5 w-3.5" />
            Adicionar primeiro registro
          </Button>
        </CardContent>
      </Card>

      <Card v-else class="border-border/80">
        <CardHeader class="pb-2 pt-4">
          <CardTitle class="text-sm font-bold text-foreground">
            Linha do tempo do veículo
          </CardTitle>
        </CardHeader>
        <CardContent class="divide-y divide-border p-0">
          <div
            v-for="rec in filteredRecords"
            :key="rec.id"
            class="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="flex min-w-0 items-start gap-3">
              <div
                class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                :class="RECORD_TYPE_META[rec.type].badgeClass"
              >
                <component :is="RECORD_TYPE_META[rec.type].icon" class="h-4 w-4" />
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <TruncatedText :text="rec.title" class="text-sm font-semibold text-foreground" />
                  <Badge v-if="rec.hasLinkedExpense" variant="outline" class="text-[10px] text-primary border-primary/40">
                    Lançado nas Finanças
                  </Badge>
                </div>

                <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{{ formatBrDate(rec.serviceDate) }}</span>
                  <span v-if="rec.kmAtService != null">· {{ formatKm(rec.kmAtService) }}</span>
                  <span v-if="rec.shopName">· {{ rec.shopName }}</span>
                </div>

                <div
                  v-if="rec.nextDueKm != null || rec.nextDueDate"
                  class="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-medium text-primary"
                >
                  <span v-if="rec.nextDueKm != null">
                    Próxima revisão: {{ formatKm(rec.nextDueKm) }}
                  </span>
                  <span v-if="rec.nextDueDate">
                    Próximo vencimento: {{ formatBrDate(rec.nextDueDate) }}
                  </span>
                </div>

                <p v-if="rec.notes" class="mt-1 text-xs text-muted-foreground">
                  {{ rec.notes }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center justify-end gap-3 pl-12 sm:pl-0">
              <span
                v-if="rec.cost != null && rec.cost > 0"
                class="text-sm font-bold text-foreground tabular-nums"
              >
                {{ formatCurrency(rec.cost) }}
              </span>

              <button
                type="button"
                class="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                title="Excluir registro"
                @click="handleDeleteRecord(rec)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </CardContent>
      </Card>
    </template>

    <!-- Gaveta 1: Cadastrar / Editar Veículo -->
    <Sheet
      :open="vehicleDrawerOpen"
      :title="editingVehicle ? 'Editar veículo' : 'Cadastrar veículo'"
      description="Informe os dados básicos e a quilometragem atual para acompanhar revisões."
      @update:open="vehicleDrawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveVehicle">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Apelido ou Modelo</label>
            <input
              v-model="vName"
              type="text"
              maxlength="100"
              required
              placeholder="Ex.: Honda Civic, Carro da Casa"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Versão / Marca (opcional)</label>
            <input
              v-model="vBrandModel"
              type="text"
              maxlength="120"
              placeholder="Ex.: EXL 2.0 Automático"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Placa</label>
            <input
              v-model="vPlate"
              type="text"
              maxlength="12"
              placeholder="ABC1D23"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm uppercase text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Ano</label>
            <input
              v-model.number="vYear"
              type="number"
              min="1950"
              max="2100"
              placeholder="2023"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Combustível</label>
            <select
              v-model="vFuelType"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option v-for="(lbl, key) in FUEL_LABELS" :key="key" :value="key">
                {{ lbl }}
              </option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">KM Atual</label>
            <input
              v-model.number="vCurrentKm"
              type="number"
              min="0"
              placeholder="45000"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div v-if="hasPartner">
          <label
            class="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 text-xs font-medium text-foreground"
          >
            <input
              v-model="vIsShared"
              type="checkbox"
              class="h-4 w-4 rounded border-input accent-primary"
            />
            Compartilhar veículo e histórico com o par
          </label>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="vehicleDrawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingVehicle">
            {{ savingVehicle ? 'Salvando...' : 'Salvar veículo' }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- Gaveta 2: Atualização Rápida de KM -->
    <Sheet
      :open="kmDrawerOpen"
      title="Atualizar quilometragem atual"
      description="Manter o KM atualizado ajuda o DuoPact a avisar quando uma revisão estiver próxima."
      @update:open="kmDrawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveQuickKm">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-foreground">Odômetro atual (km)</label>
          <input
            v-model.number="quickKmValue"
            type="number"
            min="0"
            required
            class="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-base font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="kmDrawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingKm">
            {{ savingKm ? 'Salvando...' : 'Confirmar KM' }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- Gaveta 3: Novo Registro de Manutenção / Documento / Abastecimento -->
    <Sheet
      :open="recordDrawerOpen"
      title="Novo registro no histórico"
      description="Salve revisões, trocas de peças, documentos ou abastecimentos do veículo."
      @update:open="recordDrawerOpen = $event"
    >
      <form class="space-y-4" @submit.prevent="handleSaveRecord">
        <!-- Atalhos Rápidos -->
        <div class="space-y-1.5">
          <p class="text-[11px] font-semibold text-muted-foreground">
            Preenchimento rápido:
          </p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in SERVICE_PRESETS"
              :key="preset.title"
              type="button"
              class="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10"
              @click="applyServicePreset(preset)"
            >
              {{ preset.title }}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Tipo</label>
            <select
              v-model="rType"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option v-for="(meta, key) in RECORD_TYPE_META" :key="key" :value="key">
                {{ meta.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1.5 sm:col-span-2">
            <label class="text-xs font-semibold text-foreground">Serviço ou descrição</label>
            <input
              v-model="rTitle"
              type="text"
              maxlength="140"
              required
              placeholder="Ex.: Troca de óleo 5W30 e filtro"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Data realizada</label>
            <input
              v-model="rServiceDate"
              type="date"
              required
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">KM no momento</label>
            <input
              v-model.number="rKmAtService"
              type="number"
              min="0"
              placeholder="Ex.: 52000"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Valor pago (opcional)</label>
            <CurrencyInput v-model="rCost" placeholder="0,00" />
          </div>
        </div>

        <!-- Próximo Alerta (KM ou Data) -->
        <div class="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-semibold text-foreground">Próxima troca com (KM)</label>
              <div class="flex gap-1">
                <button
                  type="button"
                  class="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                  @click="addKmOffset(5000)"
                >
                  +5 mil
                </button>
                <button
                  type="button"
                  class="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                  @click="addKmOffset(10000)"
                >
                  +10 mil
                </button>
              </div>
            </div>
            <input
              v-model.number="rNextDueKm"
              type="number"
              min="0"
              placeholder="Opcional (ex.: 62000)"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Próximo vencimento (data)</label>
            <input
              v-model="rNextDueDate"
              type="date"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Oficina / Local (opcional)</label>
            <input
              v-model="rShopName"
              type="text"
              maxlength="100"
              placeholder="Ex.: Porto Seguro, Oficina Central"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-foreground">Observações (opcional)</label>
            <input
              v-model="rNotes"
              type="text"
              maxlength="240"
              placeholder="Ex.: Garantia de 12 meses na peça"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div v-if="rCost !== '' && Number(rCost) > 0">
          <label
            class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs font-medium text-foreground"
          >
            <input
              v-model="rRecordExpense"
              type="checkbox"
              class="h-4 w-4 rounded border-input accent-primary"
            />
            Registrar este valor também como saída já quitada nas Finanças do mês
          </label>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" @click="recordDrawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" size="sm" :disabled="savingRecord">
            {{ savingRecord ? 'Salvando...' : 'Salvar registro' }}
          </Button>
        </div>
      </form>
    </Sheet>
  </div>
</template>
