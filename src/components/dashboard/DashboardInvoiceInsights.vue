<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { SavedInvoiceAnalysis } from '@/api/invoices.api'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import { formatCurrency, formatPeriodLabel } from '@/utils/month'
import { isMyResource } from '@/utils/owner'
import {
  Car,
  ChevronRight,
  CreditCard,
  Flame,
  HeartPulse,
  Home,
  Layers,
  PieChart,
  Plane,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tv,
  Utensils,
} from 'lucide-vue-next'

const props = defineProps<{
  invoices: SavedInvoiceAnalysis[]
  referenceMonth: string
  scopeFilter: 'individual' | 'shared'
  currentUserId: string | null
}>()

const scopedInvoices = computed(() => {
  if (props.scopeFilter === 'shared') {
    return props.invoices.filter((inv) => Boolean(inv.isShared))
  }
  return props.invoices.filter((inv) => isMyResource(inv.owner ?? null, props.currentUserId))
})

const targetMonth = computed<string | null>(() => {
  if (scopedInvoices.value.length === 0) return null
  const hasCurrentMonth = scopedInvoices.value.some(
    (inv) => inv.referenceMonth === props.referenceMonth,
  )
  if (hasCurrentMonth) return props.referenceMonth

  const sortedMonths = Array.from(
    new Set(scopedInvoices.value.map((inv) => inv.referenceMonth)),
  ).sort((a, b) => b.localeCompare(a))

  return sortedMonths[0] ?? null
})

const isFallbackMonth = computed(
  () => Boolean(targetMonth.value && targetMonth.value !== props.referenceMonth),
)

const activeAnalyses = computed(() => {
  if (!targetMonth.value) return []
  return scopedInvoices.value.filter((inv) => inv.referenceMonth === targetMonth.value)
})

const allItems = computed(() => activeAnalyses.value.flatMap((inv) => inv.items || []))

const totalAnalyzedAmount = computed(() =>
  allItems.value.reduce((sum, item) => sum + Number(item.amount || 0), 0),
)

const cardNamesLabel = computed(() => {
  const names = Array.from(new Set(activeAnalyses.value.map((a) => a.cardName)))
  return names.join(', ')
})

const topCategories = computed(() => {
  const total = totalAnalyzedAmount.value || 1
  const map = new Map<string, { category: string; amount: number; count: number; share: number }>()

  for (const item of allItems.value) {
    const cat = item.category || 'Outros'
    const prev = map.get(cat) ?? { category: cat, amount: 0, count: 0, share: 0 }
    prev.amount += Number(item.amount || 0)
    prev.count += 1
    map.set(cat, prev)
  }

  return Array.from(map.values())
    .map((entry) => ({
      ...entry,
      share: Math.round((entry.amount / total) * 100),
    }))
    .sort((a, b) => b.amount - a.amount)
})

const topCategory = computed(() => topCategories.value[0] ?? null)

const topMerchant = computed(() => {
  const total = totalAnalyzedAmount.value || 1
  const map = new Map<string, { merchant: string; amount: number; count: number; share: number }>()

  for (const item of allItems.value) {
    const key = (item.merchant || item.description || '').trim()
    if (!key) continue
    const prev = map.get(key) ?? { merchant: key, amount: 0, count: 0, share: 0 }
    prev.amount += Number(item.amount || 0)
    prev.count += 1
    map.set(key, prev)
  }

  const sorted = Array.from(map.values())
    .map((entry) => ({
      ...entry,
      share: Math.round((entry.amount / total) * 100),
    }))
    .sort((a, b) => b.amount - a.amount)

  return sorted[0] ?? null
})

const installmentsSummary = computed(() => {
  const total = totalAnalyzedAmount.value || 1
  const instItems = allItems.value.filter((i) => Boolean(i.installment))
  const amount = instItems.reduce((s, i) => s + Number(i.amount || 0), 0)
  return {
    count: instItems.length,
    amount,
    share: Math.round((amount / total) * 100),
  }
})

const averageTicket = computed(() => {
  if (allItems.value.length === 0) return 0
  return totalAnalyzedAmount.value / allItems.value.length
})

function getCategoryIcon(cat: string) {
  if (cat.includes('Delivery') || cat.includes('Restaurante')) return Utensils
  if (cat.includes('Supermercado')) return ShoppingCart
  if (cat.includes('Transporte')) return Car
  if (cat.includes('Compras')) return ShoppingBag
  if (cat.includes('Assinaturas')) return Tv
  if (cat.includes('Saúde')) return HeartPulse
  if (cat.includes('Casa')) return Home
  if (cat.includes('Lazer')) return Plane
  return Layers
}
</script>

<template>
  <Card v-if="activeAnalyses.length > 0 && allItems.length > 0" class="flex flex-col">
    <CardHeader class="flex flex-row items-center justify-between gap-2 border-b border-border px-5 py-3.5">
      <div class="flex items-center gap-2 min-w-0">
        <PieChart class="h-4 w-4 shrink-0 text-primary" />
        <CardTitle class="text-sm font-semibold truncate">
          Insights das Faturas
        </CardTitle>
        <Badge
          :variant="isFallbackMonth ? 'warning' : 'secondary'"
          class="text-[10px] px-1.5 py-0 font-medium shrink-0"
        >
          {{
            isFallbackMonth && targetMonth
              ? `Última: ${formatPeriodLabel(targetMonth)}`
              : targetMonth
                ? formatPeriodLabel(targetMonth)
                : ''
          }}
        </Badge>
      </div>

      <RouterLink
        to="/invoices"
        class="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline shrink-0"
      >
        <span>Detalhes</span>
        <ChevronRight class="h-3.5 w-3.5" />
      </RouterLink>
    </CardHeader>

    <CardContent class="flex-1 space-y-4 p-4 sm:p-5">
      <!-- Subtítulo compacto com cartões e total analisado -->
      <div class="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
        <span class="text-muted-foreground truncate">
          {{ cardNamesLabel }} · {{ allItems.length }} compras
        </span>
        <strong class="font-bold tabular-nums text-foreground shrink-0">
          {{ formatCurrency(totalAnalyzedAmount) }}
        </strong>
      </div>

      <!-- 3 Destaques Principais:
           Em notebooks menores (md..1439px, card largo) ficam em 3 colunas lado a lado;
           Em telas web amplas (1440px+, painel lateral direito) ficam em lista horizontal limpa -->
      <div class="grid grid-cols-1 gap-2.5 md:grid-cols-3 min-[1440px]:grid-cols-1">
        <!-- 1. Categoria nº 1 -->
        <div
          v-if="topCategory"
          class="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
              <Flame class="h-4 w-4" />
            </div>
            <div class="min-w-0">
              <span class="block text-[10px] font-medium text-muted-foreground">
                Categoria nº 1
              </span>
              <TruncatedText
                :text="topCategory.category"
                class="text-xs font-bold text-foreground"
              />
            </div>
          </div>

          <div class="text-right shrink-0 tabular-nums">
            <div class="text-xs font-bold text-primary">
              {{ formatCurrency(topCategory.amount) }}
            </div>
            <span class="text-[10px] text-muted-foreground">
              {{ topCategory.share }}% · {{ topCategory.count }}x
            </span>
          </div>
        </div>

        <!-- 2. Maior foco de gasto -->
        <div
          v-if="topMerchant"
          class="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Store class="h-4 w-4" />
            </div>
            <div class="min-w-0">
              <span class="block text-[10px] font-medium text-muted-foreground">
                Maior foco
              </span>
              <TruncatedText
                :text="topMerchant.merchant"
                class="text-xs font-bold text-foreground"
              />
            </div>
          </div>

          <div class="text-right shrink-0 tabular-nums">
            <div class="text-xs font-bold text-foreground">
              {{ formatCurrency(topMerchant.amount) }}
            </div>
            <span class="text-[10px] text-muted-foreground">
              {{ topMerchant.count }}x ({{ topMerchant.share }}%)
            </span>
          </div>
        </div>

        <!-- 3. Parcelados ou Ticket Médio -->
        <div class="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5">
          <template v-if="installmentsSummary.count > 0">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                <Repeat class="h-4 w-4" />
              </div>
              <div class="min-w-0">
                <span class="block text-[10px] font-medium text-muted-foreground">
                  Parcelados na fatura
                </span>
                <span class="block text-xs font-bold text-foreground truncate">
                  {{ installmentsSummary.count }} {{ installmentsSummary.count === 1 ? 'parcela' : 'parcelas' }}
                </span>
              </div>
            </div>

            <div class="text-right shrink-0 tabular-nums">
              <div class="text-xs font-bold text-foreground">
                {{ formatCurrency(installmentsSummary.amount) }}
              </div>
              <span class="text-[10px] text-muted-foreground">
                {{ installmentsSummary.share }}% do total
              </span>
            </div>
          </template>

          <template v-else>
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                <CreditCard class="h-4 w-4" />
              </div>
              <div class="min-w-0">
                <span class="block text-[10px] font-medium text-muted-foreground">
                  Ticket médio
                </span>
                <span class="block text-xs font-bold text-foreground truncate">
                  100% à vista
                </span>
              </div>
            </div>

            <div class="text-right shrink-0 tabular-nums">
              <div class="text-xs font-bold text-foreground">
                {{ formatCurrency(averageTicket) }}
              </div>
              <span class="text-[10px] text-muted-foreground">
                por compra
              </span>
            </div>
          </template>
        </div>
      </div>

      <!-- Divisão por Categoria:
           Em notebooks menores (md..1439px) distribui em grade 2x2;
           Em telas web amplas (1440px+, coluna direita) empilha verticalmente -->
      <div class="space-y-2.5 border-t border-border/70 pt-3.5">
        <div class="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Principais categorias</span>
          <span>Top {{ Math.min(topCategories.length, 4) }}</span>
        </div>

        <div class="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2 min-[1440px]:grid-cols-1">
          <div
            v-for="cat in topCategories.slice(0, 4)"
            :key="cat.category"
            class="space-y-1.5"
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-1.5 min-w-0">
                <component
                  :is="getCategoryIcon(cat.category)"
                  class="h-3.5 w-3.5 shrink-0 text-primary"
                />
                <TruncatedText
                  :text="cat.category"
                  class="font-medium text-foreground"
                />
              </div>

              <div class="shrink-0 tabular-nums text-right">
                <span class="font-semibold text-foreground">
                  {{ formatCurrency(cat.amount) }}
                </span>
                <span class="ml-1 text-[11px] text-muted-foreground">
                  ({{ cat.share }}%)
                </span>
              </div>
            </div>

            <Progress
              :model-value="cat.share"
              class="h-1.5"
              indicator-class="bg-primary"
            />
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
