<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import MonthBar from '@/components/dashboard/MonthBar.vue'
import { ChevronRight, Flag, Pencil, Users } from 'lucide-vue-next'

const props = defineProps<{
  loading: boolean
  title: string
  income: number
  incomesCount: number
  paid: number
  pending: number
  billsCount: number
  savings: number
  savingsPaid: boolean
  free: number
  freePerWeek: number
  showCouple: boolean
  canCloseMonth: boolean
  formatCurrency: (value: number) => string
}>()

const emit = defineEmits<{
  income: []
  savings: []
  couple: []
  checkin: []
}>()

const headerButton = 'text-month-foreground/80 hover:bg-month-foreground/10 hover:text-month-foreground'
const figure = 'mt-1 block font-display text-lg font-bold tabular-nums sm:text-xl'
const cell =
  'group flex min-w-0 flex-col items-start justify-start rounded-lg p-2.5 text-left transition-colors focus-visible:outline-month-foreground'
</script>

<template>
  <section
    class="p-4 text-month-foreground transition-colors sm:p-6"
    :class="props.free >= 0 ? 'bg-month' : 'bg-month-negative'"
    aria-label="Resumo do mês"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 class="text-sm font-semibold text-month-foreground/80">{{ props.title }}</h2>
      <div class="-mr-2 flex items-center gap-1">
        <Button
          v-if="props.showCouple"
          variant="ghost"
          size="xs"
          :class="headerButton"
          @click="emit('couple')"
        >
          <Users class="h-3.5 w-3.5" />
          Comparar casal
        </Button>
        <Button
          v-if="props.canCloseMonth"
          variant="ghost"
          size="xs"
          :class="headerButton"
          title="Registrar quanto sobrou no fim do mês"
          @click="emit('checkin')"
        >
          <Flag class="h-3.5 w-3.5" />
          Fechar mês
        </Button>
      </div>
    </div>

    <div v-if="props.loading" class="mt-4 space-y-4">
      <Skeleton class="h-12 w-56 bg-month-foreground/15" />
      <Skeleton class="h-3.5 w-full rounded-full bg-month-foreground/15" />
      <Skeleton class="h-14 w-full bg-month-foreground/15" />
    </div>

    <template v-else>
      <div class="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <p class="font-display text-4xl font-extrabold leading-none tracking-tight tabular-nums sm:text-6xl">
          {{ props.formatCurrency(props.free) }}
        </p>
        <p class="max-w-xs text-xs leading-relaxed text-month-foreground/75 sm:text-right">
          <template v-if="props.free > 0">
            Dá cerca de
            <strong class="font-semibold tabular-nums text-month-foreground">{{ props.formatCurrency(props.freePerWeek) }}</strong>
            por semana
          </template>
          <template v-else-if="props.free === 0">Nada livre para gastar neste mês</template>
          <template v-else>Contas e reserva passam da renda deste mês</template>
        </p>
      </div>

      <MonthBar
        class="mt-5"
        :paid="props.paid"
        :pending="props.pending"
        :savings="props.savings"
        :free="props.free"
      />

      <div class="-mx-2.5 mt-2 grid grid-cols-2 gap-1 md:grid-cols-4">
        <div :class="cell">
          <button type="button" class="block w-full text-left" title="Adicionar ou revisar ganhos do mês" @click="emit('income')">
            <span class="flex items-center gap-1.5 text-xs text-month-foreground/75">
              Renda do mês
              <Pencil class="h-3 w-3" aria-hidden="true" />
            </span>
            <span :class="figure">{{ props.formatCurrency(props.income) }}</span>
          </button>
          <RouterLink
            v-if="props.incomesCount > 0"
            to="/incomes"
            class="inline-flex items-center text-[11px] text-month-foreground/70 hover:text-month-foreground hover:underline"
          >
            Ver {{ props.incomesCount }} {{ props.incomesCount === 1 ? 'entrada' : 'entradas' }}
            <ChevronRight class="h-3 w-3" />
          </RouterLink>
          <span v-else class="text-[11px] text-month-foreground/70">
            {{ props.income > 0 ? 'Toque para somar um ganho' : 'Informe sua renda' }}
          </span>
        </div>

        <div :class="cell">
          <span class="flex items-center gap-1.5 text-xs text-month-foreground/75">
            <span class="h-2.5 w-2.5 rounded-sm bg-emerald-400" aria-hidden="true" />
            Pago
          </span>
          <span :class="figure">{{ props.formatCurrency(props.paid) }}</span>
          <span class="text-[11px] text-month-foreground/70">
            de <span class="tabular-nums">{{ props.formatCurrency(props.paid + props.pending) }}</span> em contas
          </span>
        </div>

        <div :class="cell">
          <span class="flex items-center gap-1.5 text-xs text-month-foreground/75">
            <span class="h-2.5 w-2.5 rounded-sm bg-amber-400" aria-hidden="true" />
            Contas a pagar
          </span>
          <span :class="figure">{{ props.formatCurrency(props.pending) }}</span>
          <span class="text-[11px] text-month-foreground/70">
            {{ props.billsCount }} {{ props.billsCount === 1 ? 'conta em aberto' : 'contas em aberto' }}
          </span>
        </div>

        <button
          type="button"
          :class="[cell, 'hover:bg-month-foreground/10']"
          title="Definir ou editar meta de reserva do mês"
          @click="emit('savings')"
        >
          <span class="flex items-center gap-1.5 text-xs text-month-foreground/75">
            <span class="h-2.5 w-2.5 rounded-sm bg-sky-300" aria-hidden="true" />
            Guardar
            <Pencil class="h-3 w-3" aria-hidden="true" />
          </span>
          <span :class="figure">{{ props.formatCurrency(props.savings) }}</span>
          <span class="block text-[11px] text-month-foreground/70">
            {{ props.savings > 0 ? (props.savingsPaid ? 'Já separado' : 'Ainda por separar') : 'Definir meta' }}
          </span>
        </button>
      </div>
    </template>
  </section>
</template>
