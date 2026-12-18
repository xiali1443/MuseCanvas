<script setup lang="ts">
import { brandMarkUrl, brandName, brandTagline } from '../assets/brand'
defineProps<{ compact?: boolean }>()
</script>

<template>
  <span class="mc-brand" :class="{ 'mc-brand--compact': compact }" :aria-label="brandName">
    <img :src="brandMarkUrl" alt="" width="34" height="34" draggable="false">
    <span class="mc-brand-wordmark">Muse<span>Canvas</span>
      <span v-if="!compact" class="mc-brand-tagline">{{ brandTagline.toUpperCase() }}</span>
    </span>
  </span>
</template>
