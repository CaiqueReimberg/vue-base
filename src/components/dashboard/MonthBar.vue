<script setup lang="ts">
import { computed } from 'vue'

// Régua do mês: mostra em que a renda se divide. Feita para fundo escuro.
const props = defineProps<{
  paid: number
  pending: number
  savings: number
  free: number
}>()

const segments = computed(() => {
  const list = [
    { key: 'paid', label: 'Pago', value: props.paid, color: 'bg-emerald-400' },
    { key: 'pending', label: 'Contas a pagar', value: props.pending, color: 'bg-amber-400' },
    { key: 'savings', label: 'Guardar', value: props.savings, color: 'bg-sky-300' },
    { key: 'free', label: 'Livre', value: props.free, color: 'bg-month-foreground' },
  ].map((s) => ({ ...s, value: Math.max(s.value, 0) }))
  const total = list.reduce((sum, s) => sum + s.value, 0)
  return list
    .filter((s) => s.value > 0)
    .map((s) => ({ ...s, percent: (s.value / total) * 100 }))
})

const description = computed(
  () =>
    'Divisão da renda do mês: ' +
    segments.value.map((s) => `${s.label} ${Math.round(s.percent)}%`).join(', '),
)
</script>

<template>
  <div
    class="flex h-3.5 w-full gap-0.5 overflow-hidden rounded-full bg-month-foreground/15"
    role="img"
    :aria-label="segments.length ? description : 'Sem renda ou contas neste mês'"
  >
    <div
      v-for="segment in segments"
      :key="segment.key"
      class="h-full min-w-1 transition-[flex-basis] duration-500 ease-out"
      :class="segment.color"
      :style="{ flexBasis: `${segment.percent}%` }"
      :title="`${segment.label}: ${Math.round(segment.percent)}%`"
    />
  </div>
</template>
