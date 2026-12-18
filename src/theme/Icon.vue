<script setup lang="ts">
import { computed } from 'vue'
import { ICONS, type IconName } from './icons'

const props = defineProps<{ name: IconName; size?: number | `${number}`; label?: string }>()
const nodes = computed(() => ICONS[props.name] ?? ICONS.info)
const dimensions = computed(() => {
  const size = Number(props.size)
  return Number.isFinite(size) && size > 0 && size <= 192
    ? { width: `${size}px`, height: `${size}px` }
    : undefined
})
</script>

<template>
  <svg class="mc-icon" :style="dimensions" viewBox="0 0 24 24"
       fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"
       :aria-hidden="label ? undefined : 'true'" :role="label ? 'img' : undefined" :aria-label="label"
       focusable="false">
    <component v-for="(node, index) in nodes" :is="node.tag" :key="index" v-bind="node.attrs" />
  </svg>
</template>
