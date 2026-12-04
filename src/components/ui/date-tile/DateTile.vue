<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const tileVariants = cva(
  'flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border leading-none',
  {
    variants: {
      tone: {
        pending: 'border-border bg-muted/60 text-foreground',
        urgent: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
        overdue: 'border-rose-600 bg-rose-600 text-white dark:border-rose-500 dark:bg-rose-500/90',
        paid: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        savings: 'border-primary/30 bg-primary/10 text-primary',
      },
    },
    defaultVariants: { tone: 'pending' },
  },
)

type TileVariants = VariantProps<typeof tileVariants>

const props = defineProps<{
  day?: number | null
  month?: string
  tone?: TileVariants['tone']
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div :class="cn(tileVariants({ tone: props.tone }), props.class)" aria-hidden="true">
    <template v-if="props.day">
      <span class="font-display text-lg font-bold">{{ props.day }}</span>
      <span class="mt-0.5 text-[10px] font-medium opacity-80">{{ props.month }}</span>
    </template>
    <slot v-else />
  </div>
</template>
