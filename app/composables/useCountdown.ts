/**
 * Live countdown to a server deadline (ms since epoch, server clock).
 * Returns seconds left (rounded up) and the remaining fraction of `totalMs`.
 */
export function useCountdown(deadline: () => number | null, totalMs: () => number) {
  const { serverNow } = useHub()
  const now = ref(serverNow())
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => (timer = setInterval(() => (now.value = serverNow()), 200)))
  onBeforeUnmount(() => clearInterval(timer))

  const msLeft = computed(() => {
    const d = deadline()
    return d === null ? null : Math.max(0, d - now.value)
  })
  const seconds = computed(() => (msLeft.value === null ? null : Math.ceil(msLeft.value / 1000)))
  const fraction = computed(() => (msLeft.value === null ? 1 : Math.min(1, msLeft.value / Math.max(1, totalMs()))))
  return { seconds, fraction, msLeft }
}
