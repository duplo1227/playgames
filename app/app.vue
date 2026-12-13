<script setup lang="ts">
// Marks the app as interactive (used by e2e tests to avoid clicking before hydration).
onMounted(() => (document.documentElement.dataset.ready = '1'))
</script>

<template>
  <div class="min-h-dvh">
    <NuxtPage />
    <ToastHost />
  </div>
</template>
