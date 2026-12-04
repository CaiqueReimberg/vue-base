<script setup lang="ts">
import type { Component, HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

export interface SegmentedOption {
  value: string
  label: string
  icon?: Component
  count?: number
}

const props = defineProps<{
  modelValue: string
  options: SegmentedOption[]
  label: string
  class?: HTMLAttributes['class']
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div
    role="group"
    :aria-label="props.label"
    :class="cn('inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1', props.class)"
  >
    <button
      v-for="option in props.options"
      :key="option.value"
      type="button"
      :aria-pressed="props.modelValue === option.value"
      class="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors"
      :class="
        props.modelValue === option.value
          ? 'bg-secondary text-foreground'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
      "
      @click="emit('update:modelValue', option.value)"
    >
      <component :is="option.icon" v-if="option.icon" class="h-3.5 w-3.5" aria-hidden="true" />
      <span>{{ option.label }}</span>
      <span
        v-if="option.count != null"
        class="rounded-md px-1.5 text-[10px]"
        :class="props.modelValue === option.value ? 'bg-card' : 'bg-muted'"
      >
        {{ option.count }}
      </span>
    </button>
  </div>
</template>
